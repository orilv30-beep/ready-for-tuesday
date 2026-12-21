import type {
  CalendarEvent,
  MidweekDayPlan,
  MidweekPocket,
  MidweekSummary,
  MidweekTaskSuggestion,
  Task,
  UserSettings,
} from '../types';
import {
  DEFAULT_SETTINGS,
  MIDWEEK_DAY_LABELS,
  MIDWEEK_DAY_ORDER,
} from './constants';
import {
  combineDateAndTimeIso,
  formatTime24h,
  getEventLocalDateIso,
  getMidweekDayDateIso,
  minutesToTimeString,
  parseTimeToMinutes,
} from './dateUtils';
import {
  buildScheduleBusyEventsForDate,
  getDaySchedule,
} from './scheduleEngine';
import { calculateSchoolTaskMinutes } from './schoolTimeEngine';

interface MinuteInterval {
  start: number;
  end: number;
}

function getEventMinutesOnDate(isoDateTime: string, targetDateIso: string): number {
  const localDate = getEventLocalDateIso(isoDateTime);
  if (localDate < targetDateIso) {
    return 0;
  }
  if (localDate > targetDateIso) {
    return 1440;
  }
  return parseTimeToMinutes(formatTime24h(isoDateTime));
}

function mergeClampedIntervals(
  intervals: MinuteInterval[],
  windowStart: number,
  windowEnd: number,
): MinuteInterval[] {
  const clamped = intervals
    .map((item) => ({
      start: Math.max(windowStart, item.start),
      end: Math.min(windowEnd, item.end),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  const merged: MinuteInterval[] = [];
  for (const current of clamped) {
    const prev = merged[merged.length - 1];
    if (!prev || current.start > prev.end) {
      merged.push({ ...current });
    } else {
      prev.end = Math.max(prev.end, current.end);
    }
  }
  return merged;
}

function getPeriodLabel(
  dayKey: MidweekPocket['day_key'],
  gapStartMin: number,
  gapEndMin: number,
  windowEndMin: number,
): MidweekPocket['period_label'] {
  if (dayKey === 'friday' && gapStartMin < 12 * 60) {
    return 'שישי בבוקר';
  }
  if (gapStartMin < 11 * 60) {
    return 'בוקר בעבודה';
  }
  if (windowEndMin - gapEndMin <= 75 || gapStartMin >= 13 * 60) {
    return 'לפני האיסוף';
  }
  return 'אמצע היום';
}

export function detectMidweekDayPlans(params: {
  weekStartDate: string;
  settings: UserSettings;
  tasks: Task[];
  externalEvents: CalendarEvent[];
}): MidweekDayPlan[] {
  const { weekStartDate, settings, tasks, externalEvents } = params;

  const workStart =
    settings.midweek_work_start?.trim() ||
    DEFAULT_SETTINGS.midweek_work_start ||
    '08:00';
  const fallbackEnd =
    settings.afternoon_end?.trim() || DEFAULT_SETTINGS.afternoon_end || '19:00';
  const minPocketMinutes = Math.max(
    10,
    settings.midweek_min_pocket_minutes ??
      DEFAULT_SETTINGS.midweek_min_pocket_minutes ??
      20,
  );

  return MIDWEEK_DAY_ORDER.map((dayKey) => {
    const dateIso = getMidweekDayDateIso(weekStartDate, dayKey);
    const daySchedule = getDaySchedule(settings, dayKey);
    const windowStart = workStart;
    const windowEnd = daySchedule.pickup.enabled
      ? daySchedule.pickup.time
      : fallbackEnd;
    const winStartMin = parseTimeToMinutes(windowStart);
    const winEndMin = parseTimeToMinutes(windowEnd);

    const scheduleBusyEvents = buildScheduleBusyEventsForDate(dateIso, settings);
    const externalDayEvents = externalEvents.filter(
      (ev) => getEventLocalDateIso(ev.start) === dateIso,
    );
    const busyEvents = [...scheduleBusyEvents, ...externalDayEvents].sort(
      (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
    );

    const scheduledTasks = tasks
      .filter(
        (task) =>
          task.scheduled_start &&
          task.scheduled_end &&
          task.status !== 'done' &&
          getEventLocalDateIso(task.scheduled_start) === dateIso,
      )
      .sort(
        (a, b) =>
          new Date(a.scheduled_start!).getTime() -
          new Date(b.scheduled_start!).getTime(),
      );

    const schoolTaskMinutes = calculateSchoolTaskMinutes(
      dateIso,
      settings,
      externalEvents,
    );

    if (winEndMin <= winStartMin) {
      return {
        day_key: dayKey,
        date_iso: dateIso,
        day_label: MIDWEEK_DAY_LABELS[dayKey],
        window_start: windowStart,
        window_end: windowEnd,
        busy_events: busyEvents,
        scheduled_tasks: scheduledTasks,
        free_pockets: [],
        total_free_minutes: 0,
        school_task_minutes: schoolTaskMinutes,
      };
    }

    const rawBusyIntervals: MinuteInterval[] = [
      ...busyEvents.map((ev) => ({
        start: getEventMinutesOnDate(ev.start, dateIso),
        end: getEventMinutesOnDate(ev.end, dateIso),
      })),
      ...scheduledTasks.map((task) => ({
        start: getEventMinutesOnDate(task.scheduled_start!, dateIso),
        end: getEventMinutesOnDate(task.scheduled_end!, dateIso),
      })),
    ];

    const mergedBusy = mergeClampedIntervals(
      rawBusyIntervals,
      winStartMin,
      winEndMin,
    );

    const pockets: MidweekPocket[] = [];
    let cursor = winStartMin;

    const pushGap = (gapStart: number, gapEnd: number) => {
      const duration = gapEnd - gapStart;
      if (duration < minPocketMinutes) {
        return;
      }
      const startTime = minutesToTimeString(gapStart);
      const endTime = minutesToTimeString(gapEnd);
      pockets.push({
        id: `${dateIso}:${startTime}`,
        day_key: dayKey,
        date_iso: dateIso,
        start_iso: combineDateAndTimeIso(dateIso, startTime),
        end_iso: combineDateAndTimeIso(dateIso, endTime),
        start_time: startTime,
        end_time: endTime,
        duration_minutes: duration,
        period_label: getPeriodLabel(dayKey, gapStart, gapEnd, winEndMin),
        quality: duration >= 40 ? 'prime' : 'quick',
      });
    };

    for (const busy of mergedBusy) {
      if (busy.start > cursor) {
        pushGap(cursor, busy.start);
      }
      cursor = Math.max(cursor, busy.end);
    }

    if (winEndMin > cursor) {
      pushGap(cursor, winEndMin);
    }

    const totalFreeMinutes = pockets.reduce(
      (sum, pocket) => sum + pocket.duration_minutes,
      0,
    );

    return {
      day_key: dayKey,
      date_iso: dateIso,
      day_label: MIDWEEK_DAY_LABELS[dayKey],
      window_start: windowStart,
      window_end: windowEnd,
      busy_events: busyEvents,
      scheduled_tasks: scheduledTasks,
      free_pockets: pockets,
      total_free_minutes: totalFreeMinutes,
      school_task_minutes: schoolTaskMinutes,
    };
  });
}

export function recommendTasksForPocket(params: {
  pocket: MidweekPocket;
  tasks: Task[];
  weekStartDate: string;
  limit?: number;
  schoolPlans?: Record<string, string[]>;
}): MidweekTaskSuggestion[] {
  const { pocket, tasks, weekStartDate, limit = 3, schoolPlans } = params;
  const midweekDateSet = new Set(
    MIDWEEK_DAY_ORDER.map((day) => getMidweekDayDateIso(weekStartDate, day)),
  );
  const schoolPlannedTaskIds = new Set<string>();
  if (schoolPlans) {
    for (const ids of Object.values(schoolPlans)) {
      for (const id of ids) {
        schoolPlannedTaskIds.add(id);
      }
    }
  }

  const candidates = tasks.filter((task) => {
    if (task.status === 'done') {
      return false;
    }
    if (schoolPlannedTaskIds.has(task.id)) {
      return false;
    }
    if (
      task.scheduled_start &&
      midweekDateSet.has(getEventLocalDateIso(task.scheduled_start))
    ) {
      return false;
    }
    return true;
  });

  const scored: MidweekTaskSuggestion[] = [];

  for (const task of candidates) {
    let score = 0;
    let fitLabel = '';

    switch (task.tier) {
      case 'must_this_week':
        score += 55;
        fitLabel = 'השלמה מראשון–שני';
        break;
      case 'buffer_next_week':
        score += 45;
        fitLabel = 'מקדמה לשבוע הבא';
        break;
      case 'errand':
        score += 22;
        fitLabel = 'סידור קצר ביום';
        break;
      case 'bonus_project':
        score += 15;
        fitLabel = 'פרויקט אישי';
        break;
    }

    if (task.rollover_count >= 1) {
      score += 12;
    }

    switch (task.hat) {
      case 'teaching':
        score += 12;
        break;
      case 'studio':
        score += 10;
        break;
      case 'home_errands':
        score += 6;
        break;
      case 'personal_projects':
        score += 4;
        break;
    }

    let isPartialChunk = false;
    let recommendedMinutes = task.estimated_minutes;

    if (task.estimated_minutes <= pocket.duration_minutes) {
      const fitRatio = task.estimated_minutes / Math.max(1, pocket.duration_minutes);
      score += 32 + Math.round(fitRatio * 14);
      if (fitRatio >= 0.7 && task.tier !== 'must_this_week') {
        fitLabel = 'התאמה מדויקת לחלון';
      }
    } else if (pocket.duration_minutes >= 25) {
      score += 8;
      isPartialChunk = true;
      recommendedMinutes = pocket.duration_minutes;
      fitLabel = `מקטע התקדמות (${pocket.duration_minutes} דק')`;
    } else {
      continue;
    }

    scored.push({
      task,
      fit_score: score,
      fit_label: fitLabel,
      is_partial_chunk: isPartialChunk,
      recommended_minutes: recommendedMinutes,
    });
  }

  return scored
    .sort((a, b) => {
      if (b.fit_score !== a.fit_score) {
        return b.fit_score - a.fit_score;
      }
      return a.task.estimated_minutes - b.task.estimated_minutes;
    })
    .slice(0, Math.max(1, limit));
}

export function calculateMidweekSummary(
  dayPlans: MidweekDayPlan[],
  tasks: Task[],
): MidweekSummary {
  const totalFreeMinutes = dayPlans.reduce(
    (sum, day) => sum + day.total_free_minutes,
    0,
  );
  const totalSchoolTaskMinutes = dayPlans.reduce(
    (sum, day) => sum + (day.school_task_minutes ?? 0),
    0,
  );
  const pocketsCount = dayPlans.reduce(
    (sum, day) => sum + day.free_pockets.length,
    0,
  );
  const scheduledTasksCount = dayPlans.reduce(
    (sum, day) => sum + day.scheduled_tasks.length,
    0,
  );
  const scheduledMinutes = dayPlans.reduce(
    (sum, day) =>
      sum +
      day.scheduled_tasks.reduce((daySum, task) => {
        if (task.scheduled_start && task.scheduled_end) {
          const diffMs =
            new Date(task.scheduled_end).getTime() -
            new Date(task.scheduled_start).getTime();
          if (Number.isFinite(diffMs) && diffMs > 0) {
            return daySum + Math.round(diffMs / 60_000);
          }
        }
        return daySum + Math.max(0, task.estimated_minutes);
      }, 0),
    0,
  );

  const openNextWeekTasksCount = tasks.filter(
    (t) =>
      t.status !== 'done' &&
      (t.tier === 'must_this_week' || t.tier === 'buffer_next_week'),
  ).length;
  const completedBufferCount = tasks.filter(
    (t) => t.status === 'done' && t.tier === 'buffer_next_week',
  ).length;

  return {
    total_free_minutes: totalFreeMinutes,
    total_school_task_minutes: totalSchoolTaskMinutes,
    pockets_count: pocketsCount,
    scheduled_tasks_count: scheduledTasksCount,
    scheduled_minutes: scheduledMinutes,
    open_next_week_tasks_count: openNextWeekTasksCount,
    completed_buffer_count: completedBufferCount,
  };
}
