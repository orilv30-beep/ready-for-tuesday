import type {
  CalendarEvent,
  CapacitySummary,
  SlotConflictResult,
  SprintDayKey,
  Task,
  UserSettings,
  WeeklySprint,
} from '../types';
import {
  addMinutesToIso,
  combineDateAndTimeIso,
  formatTime24h,
  getSprintDayDateIso,
  getUpcomingSundayIso,
  intervalsOverlap,
  parseTimeToMinutes,
} from './dateUtils';
import { buildScheduleBusyEventsForDate } from './scheduleEngine';

interface TimeInterval {
  start: number;
  end: number;
}

function mergeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const first = sorted[0];
  if (!first) {
    return [];
  }
  const merged: TimeInterval[] = [{ start: first.start, end: first.end }];

  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i];
    const last = merged[merged.length - 1];
    if (!current || !last) {
      continue;
    }
    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ start: current.start, end: current.end });
    }
  }
  return merged;
}

function getLocalDateIso(isoDateTime: string): string {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(isoDateTime) && !isoDateTime.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoDateTime)) {
    return isoDateTime.slice(0, 10);
  }
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) {
    return isoDateTime.slice(0, 10);
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function calculateDayExternalBlockedMorningMinutes(
  dateIso: string,
  settings: UserSettings,
  externalEvents: CalendarEvent[],
): number {
  const peakStartMs = new Date(
    combineDateAndTimeIso(dateIso, settings.morning_peak_start),
  ).getTime();
  const peakEndMs = new Date(
    combineDateAndTimeIso(dateIso, settings.morning_peak_end),
  ).getTime();

  if (
    Number.isNaN(peakStartMs) ||
    Number.isNaN(peakEndMs) ||
    peakEndMs <= peakStartMs
  ) {
    return 0;
  }

  const scheduleBusyEvents = buildScheduleBusyEventsForDate(dateIso, settings);
  const allBlockingEvents = [...scheduleBusyEvents, ...externalEvents];

  const clipped: TimeInterval[] = [];
  for (const event of allBlockingEvents) {
    if (
      event.source !== 'google_external' &&
      event.source !== 'schedule_fixed'
    ) {
      continue;
    }
    const evStart = new Date(event.start).getTime();
    const evEnd = new Date(event.end).getTime();
    if (Number.isNaN(evStart) || Number.isNaN(evEnd) || evEnd <= evStart) {
      continue;
    }
    const start = Math.max(peakStartMs, evStart);
    const end = Math.min(peakEndMs, evEnd);
    if (end > start) {
      clipped.push({ start, end });
    }
  }

  const merged = mergeIntervals(clipped);
  const totalMs = merged.reduce((sum, item) => sum + (item.end - item.start), 0);
  return Math.round(totalMs / 60_000);
}

export function calculateSprintCapacity(params: {
  sprint: WeeklySprint | null;
  tasks: Task[];
  settings: UserSettings;
  externalEvents: CalendarEvent[];
  days?: SprintDayKey[];
  weekStartDate?: string;
  includeCompleted?: boolean;
}): CapacitySummary {
  const {
    sprint,
    tasks,
    settings,
    externalEvents,
    days = ['sunday', 'monday'],
    weekStartDate,
    includeCompleted = true,
  } = params;

  const baseSunday =
    weekStartDate ?? sprint?.week_start_date ?? getUpcomingSundayIso();
  const peakStartMin = parseTimeToMinutes(settings.morning_peak_start);
  const peakEndMin = parseTimeToMinutes(settings.morning_peak_end);
  const dailyPeakMinutes = Math.max(0, peakEndMin - peakStartMin);

  const dayDates = days.map((day) => getSprintDayDateIso(baseSunday, day));
  const dayDateSet = new Set(dayDates);

  const morning_peak_total_minutes = dailyPeakMinutes * days.length;
  const external_blocked_minutes = dayDates.reduce(
    (sum, dateIso) =>
      sum + calculateDayExternalBlockedMorningMinutes(dateIso, settings, externalEvents),
    0,
  );
  const morning_peak_available_minutes = Math.max(
    0,
    morning_peak_total_minutes - external_blocked_minutes,
  );

  const sprintTasks = tasks.filter((task) => {
    if (sprint) {
      return task.sprint_id === sprint.id;
    }
    return task.sprint_id !== null || task.status !== 'backlog';
  });

  const relevantTasks = sprintTasks.filter((task) => {
    if (!includeCompleted && task.status === 'done') {
      return false;
    }
    if (days.length === 1) {
      if (!task.scheduled_start) {
        return false;
      }
      return dayDateSet.has(getLocalDateIso(task.scheduled_start));
    }
    if (task.scheduled_start) {
      return dayDateSet.has(getLocalDateIso(task.scheduled_start));
    }
    return true;
  });

  const planned_morning_minutes = relevantTasks
    .filter(
      (task) =>
        task.energy_slot === 'morning_peak' &&
        task.tier !== 'errand' &&
        task.hat !== 'home_errands',
    )
    .reduce((sum, task) => sum + Math.max(0, task.estimated_minutes), 0);

  const errands_planned_minutes = relevantTasks
    .filter((task) => task.tier === 'errand' || task.hat === 'home_errands')
    .reduce((sum, task) => sum + Math.max(0, task.estimated_minutes), 0);

  const remaining_morning_minutes =
    morning_peak_available_minutes - planned_morning_minutes;
  const errands_cap_minutes =
    Math.max(0, settings.daily_home_errands_cap_minutes) * Math.max(1, days.length);

  const bufferRatio = sprint?.has_active_studio_project ? 0.1 : 0.25;
  const roundedBuffer =
    Math.round((morning_peak_available_minutes * bufferRatio) / 15) * 15;
  const recommended_buffer_minutes =
    morning_peak_available_minutes >= 30 ? Math.max(15, roundedBuffer) : 0;

  return {
    morning_peak_total_minutes,
    external_blocked_minutes,
    morning_peak_available_minutes,
    planned_morning_minutes,
    remaining_morning_minutes,
    errands_planned_minutes,
    errands_cap_minutes,
    is_morning_overloaded:
      planned_morning_minutes > morning_peak_available_minutes,
    is_errands_over_cap: errands_planned_minutes > errands_cap_minutes,
    recommended_buffer_minutes,
  };
}

export function findSlotConflict(
  dateIso: string,
  startTime: string,
  durationMinutes: number,
  existingEvents: CalendarEvent[],
  excludeTaskId?: string,
): SlotConflictResult {
  const safeDuration = Math.max(1, Math.round(durationMinutes));
  const slotStartIso = combineDateAndTimeIso(dateIso, startTime);
  const slotEndIso = addMinutesToIso(slotStartIso, safeDuration);
  const slotStartMs = new Date(slotStartIso).getTime();
  const slotEndMs = new Date(slotEndIso).getTime();

  if (Number.isNaN(slotStartMs) || Number.isNaN(slotEndMs)) {
    return { hasConflict: false, conflictingEvent: null, suggestedStart: null };
  }

  const relevantEvents = existingEvents
    .filter((ev) => !(excludeTaskId && ev.task_id === excludeTaskId))
    .map((ev) => ({
      event: ev,
      startMs: new Date(ev.start).getTime(),
      endMs: new Date(ev.end).getTime(),
    }))
    .filter(
      (item) =>
        !Number.isNaN(item.startMs) &&
        !Number.isNaN(item.endMs) &&
        item.endMs > item.startMs,
    )
    .sort((a, b) => a.startMs - b.startMs);

  const firstConflict = relevantEvents.find((item) =>
    intervalsOverlap(slotStartMs, slotEndMs, item.startMs, item.endMs),
  );

  if (!firstConflict) {
    return {
      hasConflict: false,
      conflictingEvent: null,
      suggestedStart: null,
    };
  }

  const durationMs = safeDuration * 60_000;
  let candidateStartMs = firstConflict.endMs;

  for (const item of relevantEvents) {
    if (
      intervalsOverlap(
        candidateStartMs,
        candidateStartMs + durationMs,
        item.startMs,
        item.endMs,
      )
    ) {
      candidateStartMs = Math.max(candidateStartMs, item.endMs);
    }
  }

  const dayEndMs = new Date(combineDateAndTimeIso(dateIso, '23:59')).getTime();
  const suggestedStart =
    candidateStartMs + durationMs <= dayEndMs
      ? formatTime24h(new Date(candidateStartMs).toISOString())
      : null;

  return {
    hasConflict: true,
    conflictingEvent: firstConflict.event,
    suggestedStart,
  };
}
