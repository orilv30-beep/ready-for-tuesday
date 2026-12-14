import type {
  CalendarEvent,
  DaySchedule,
  FixedRecurringEvent,
  Task,
  UserSettings,
  WeekdayKey,
  WeeklySchedule,
} from '../types';
import {
  cloneDaySchedule,
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
  DEFAULT_WEEKLY_SCHEDULE,
  PICKUP_BLOCK_DURATION_MINUTES,
  WEEKDAY_FULL_LABELS,
  WEEKDAY_ORDER,
} from './constants';
import {
  combineDateAndTimeIso,
  formatTime24h,
  getEventLocalDateIso,
  minutesToTimeString,
  parseTimeToMinutes,
} from './dateUtils';

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTimeString(value: unknown): value is string {
  return typeof value === 'string' && HHMM_REGEX.test(value.trim());
}

export function getWeekdayKeyFromDateIso(dateIso: string): WeekdayKey {
  const datePart = dateIso.slice(0, 10);
  const parts = datePart.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const local = new Date(year, month - 1, day);
  return WEEKDAY_ORDER[local.getDay()] ?? 'sunday';
}

export function normalizeDaySchedule(
  raw: unknown,
  dayKey: WeekdayKey,
): DaySchedule {
  const fallback = cloneDaySchedule(DEFAULT_WEEKLY_SCHEDULE[dayKey]);
  if (!isRecord(raw)) {
    return fallback;
  }

  const rawSchool = isRecord(raw.school) ? raw.school : null;
  const school = {
    enabled:
      rawSchool && typeof rawSchool.enabled === 'boolean'
        ? rawSchool.enabled
        : fallback.school.enabled,
    start:
      rawSchool && isValidTimeString(rawSchool.start)
        ? rawSchool.start.trim()
        : fallback.school.start,
    end:
      rawSchool && isValidTimeString(rawSchool.end)
        ? rawSchool.end.trim()
        : fallback.school.end,
  };

  const rawPickup = isRecord(raw.pickup) ? raw.pickup : null;
  const pickup = {
    enabled:
      rawPickup && typeof rawPickup.enabled === 'boolean'
        ? rawPickup.enabled
        : fallback.pickup.enabled,
    time:
      rawPickup && isValidTimeString(rawPickup.time)
        ? rawPickup.time.trim()
        : fallback.pickup.time,
  };

  let fixed_events: FixedRecurringEvent[] = fallback.fixed_events;
  if (Array.isArray(raw.fixed_events)) {
    const validEvents: FixedRecurringEvent[] = [];
    raw.fixed_events.forEach((item, index) => {
      if (!isRecord(item)) {
        return;
      }
      const title =
        typeof item.title === 'string' ? item.title.trim() : '';
      const start = isValidTimeString(item.start) ? item.start.trim() : null;
      const end = isValidTimeString(item.end) ? item.end.trim() : null;
      if (!title || !start || !end) {
        return;
      }
      const id =
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id.trim()
          : `fixed-${dayKey}-${index + 1}`;
      const isSchoolTaskTime = item.is_school_task_time === true;
      validEvents.push({
        id,
        title,
        start,
        end,
        ...(isSchoolTaskTime ? { is_school_task_time: true } : {}),
      });
    });
    fixed_events = validEvents;
  }

  return { school, pickup, fixed_events };
}

/**
 * Normalizes a raw weekly_schedule payload from storage (or migrates legacy
 * settings where weekly_schedule is missing). Never throws on old or partial data.
 * Does NOT carry over the legacy 15:30 pickup time — always falls back to 15:45 defaults.
 */
export function normalizeWeeklySchedule(raw: unknown): WeeklySchedule {
  if (!isRecord(raw)) {
    return cloneDefaultWeeklySchedule();
  }
  return {
    sunday: normalizeDaySchedule(raw.sunday, 'sunday'),
    monday: normalizeDaySchedule(raw.monday, 'monday'),
    tuesday: normalizeDaySchedule(raw.tuesday, 'tuesday'),
    wednesday: normalizeDaySchedule(raw.wednesday, 'wednesday'),
    thursday: normalizeDaySchedule(raw.thursday, 'thursday'),
    friday: normalizeDaySchedule(raw.friday, 'friday'),
    saturday: normalizeDaySchedule(raw.saturday, 'saturday'),
  };
}

export function getDaySchedule(
  settings: UserSettings,
  dayOrDateIso: WeekdayKey | string,
): DaySchedule {
  const dayKey: WeekdayKey = (WEEKDAY_ORDER as readonly string[]).includes(
    dayOrDateIso,
  )
    ? (dayOrDateIso as WeekdayKey)
    : getWeekdayKeyFromDateIso(dayOrDateIso);

  const schedule = settings.weekly_schedule?.[dayKey];
  if (!schedule) {
    return cloneDaySchedule(DEFAULT_WEEKLY_SCHEDULE[dayKey]);
  }
  return schedule;
}

/**
 * Builds locked recurring schedule blocks (school, daycare pickup + 30m,
 * and fixed recurring events) for a specific calendar date.
 */
export function buildScheduleBusyEventsForDate(
  dateIso: string,
  settings: UserSettings,
): CalendarEvent[] {
  const daySchedule = getDaySchedule(settings, dateIso);
  const events: CalendarEvent[] = [];

  if (daySchedule.school.enabled) {
    const startMin = parseTimeToMinutes(daySchedule.school.start);
    const endMin = parseTimeToMinutes(daySchedule.school.end);
    if (endMin > startMin) {
      events.push({
        id: `schedule-school-${dateIso}`,
        source: 'schedule_fixed',
        title: 'בית ספר',
        start: combineDateAndTimeIso(dateIso, daySchedule.school.start),
        end: combineDateAndTimeIso(dateIso, daySchedule.school.end),
        calendar_id: 'schedule',
        is_locked: true,
      });
    }
  }

  if (daySchedule.pickup.enabled && isValidTimeString(daySchedule.pickup.time)) {
    const pickupStartMin = parseTimeToMinutes(daySchedule.pickup.time);
    const pickupEndMin = Math.min(
      1439,
      pickupStartMin + PICKUP_BLOCK_DURATION_MINUTES,
    );
    if (pickupEndMin > pickupStartMin) {
      events.push({
        id: `schedule-pickup-${dateIso}`,
        source: 'schedule_fixed',
        title: 'איסוף מהגן',
        start: combineDateAndTimeIso(dateIso, daySchedule.pickup.time),
        end: combineDateAndTimeIso(dateIso, minutesToTimeString(pickupEndMin)),
        calendar_id: 'schedule',
        is_locked: true,
      });
    }
  }

  for (const fixed of daySchedule.fixed_events) {
    const startMin = parseTimeToMinutes(fixed.start);
    const endMin = parseTimeToMinutes(fixed.end);
    if (endMin > startMin && fixed.title.trim().length > 0) {
      events.push({
        id: `schedule-fixed-${fixed.id}-${dateIso}`,
        source: 'schedule_fixed',
        title: fixed.title.trim(),
        start: combineDateAndTimeIso(dateIso, fixed.start),
        end: combineDateAndTimeIso(dateIso, fixed.end),
        calendar_id: 'schedule',
        is_locked: true,
        ...(fixed.is_school_task_time ? { is_school_task_time: true } : {}),
      });
    }
  }

  return events.sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
  );
}

export interface DayFreeWindow {
  start_time: string;
  end_time: string;
  start_iso: string;
  end_iso: string;
  duration_minutes: number;
}

export interface DayFreeWindowsResult {
  day_key: WeekdayKey;
  date_iso: string;
  window_start: string;
  window_end: string;
  busy_events: CalendarEvent[];
  free_windows: DayFreeWindow[];
  total_free_minutes: number;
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

/**
 * Calculates free windows and total free minutes for ANY day of the week,
 * subtracting the day's recurring schedule blocks (school, pickup + 30m,
 * fixed events), external calendar events, and scheduled non-done tasks.
 */
export function calculateDayFreeWindows(params: {
  dateIso: string;
  settings: UserSettings;
  externalEvents?: CalendarEvent[];
  tasks?: Task[];
  windowStart?: string;
  windowEnd?: string;
  minWindowMinutes?: number;
}): DayFreeWindowsResult {
  const {
    dateIso,
    settings,
    externalEvents = [],
    tasks = [],
    windowStart = '08:00',
    windowEnd = settings.afternoon_end?.trim() || DEFAULT_SETTINGS.afternoon_end,
    minWindowMinutes = Math.max(
      10,
      settings.midweek_min_pocket_minutes ??
        DEFAULT_SETTINGS.midweek_min_pocket_minutes ??
        20,
    ),
  } = params;

  const dayKey = getWeekdayKeyFromDateIso(dateIso);
  const scheduleBusy = buildScheduleBusyEventsForDate(dateIso, settings);
  const externalBusy = externalEvents.filter(
    (ev) => getEventLocalDateIso(ev.start) === dateIso,
  );
  const busyEvents = [...scheduleBusy, ...externalBusy].sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime(),
  );

  const scheduledTasks = tasks.filter(
    (task) =>
      task.scheduled_start &&
      task.scheduled_end &&
      task.status !== 'done' &&
      getEventLocalDateIso(task.scheduled_start) === dateIso,
  );

  const winStartMin = parseTimeToMinutes(windowStart);
  const winEndMin = parseTimeToMinutes(windowEnd);

  if (winEndMin <= winStartMin) {
    return {
      day_key: dayKey,
      date_iso: dateIso,
      window_start: windowStart,
      window_end: windowEnd,
      busy_events: busyEvents,
      free_windows: [],
      total_free_minutes: 0,
    };
  }

  const rawIntervals = [
    ...busyEvents.map((ev) => ({
      start: Math.max(winStartMin, getEventMinutesOnDate(ev.start, dateIso)),
      end: Math.min(winEndMin, getEventMinutesOnDate(ev.end, dateIso)),
    })),
    ...scheduledTasks.map((task) => ({
      start: Math.max(
        winStartMin,
        getEventMinutesOnDate(task.scheduled_start!, dateIso),
      ),
      end: Math.min(
        winEndMin,
        getEventMinutesOnDate(task.scheduled_end!, dateIso),
      ),
    })),
  ]
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const item of rawIntervals) {
    const prev = merged[merged.length - 1];
    if (!prev || item.start > prev.end) {
      merged.push({ ...item });
    } else {
      prev.end = Math.max(prev.end, item.end);
    }
  }

  const freeWindows: DayFreeWindow[] = [];
  let cursor = winStartMin;

  const pushGap = (gapStart: number, gapEnd: number) => {
    const duration = gapEnd - gapStart;
    if (duration < minWindowMinutes) {
      return;
    }
    const startTime = minutesToTimeString(gapStart);
    const endTime = minutesToTimeString(gapEnd);
    freeWindows.push({
      start_time: startTime,
      end_time: endTime,
      start_iso: combineDateAndTimeIso(dateIso, startTime),
      end_iso: combineDateAndTimeIso(dateIso, endTime),
      duration_minutes: duration,
    });
  };

  for (const busy of merged) {
    if (busy.start > cursor) {
      pushGap(cursor, busy.start);
    }
    cursor = Math.max(cursor, busy.end);
  }
  if (winEndMin > cursor) {
    pushGap(cursor, winEndMin);
  }

  const totalFreeMinutes = freeWindows.reduce(
    (sum, win) => sum + win.duration_minutes,
    0,
  );

  return {
    day_key: dayKey,
    date_iso: dateIso,
    window_start: windowStart,
    window_end: windowEnd,
    busy_events: busyEvents,
    free_windows: freeWindows,
    total_free_minutes: totalFreeMinutes,
  };
}

export function validateWeeklySchedule(schedule: WeeklySchedule): string | null {
  for (const dayKey of WEEKDAY_ORDER) {
    const day = schedule[dayKey];
    const dayLabel = WEEKDAY_FULL_LABELS[dayKey];
    if (day.school.enabled) {
      if (
        !isValidTimeString(day.school.start) ||
        !isValidTimeString(day.school.end)
      ) {
        return `שעות בית הספר ב${dayLabel} אינן תקינות.`;
      }
      if (parseTimeToMinutes(day.school.end) <= parseTimeToMinutes(day.school.start)) {
        return `שעת סיום בית הספר ב${dayLabel} חייבת להיות מאוחרת משעת ההתחלה.`;
      }
    }
    if (day.pickup.enabled && !isValidTimeString(day.pickup.time)) {
      return `שעת האיסוף ב${dayLabel} אינה תקינה.`;
    }
    for (const ev of day.fixed_events) {
      if (!ev.title.trim()) {
        return `יש להזין כותרת לכל אירוע קבוע ב${dayLabel}.`;
      }
      if (!isValidTimeString(ev.start) || !isValidTimeString(ev.end)) {
        return `שעות האירוע "${ev.title}" ב${dayLabel} אינן תקינות.`;
      }
      if (parseTimeToMinutes(ev.end) <= parseTimeToMinutes(ev.start)) {
        return `שעת הסיום של "${ev.title}" ב${dayLabel} חייבת להיות מאוחרת משעת ההתחלה.`;
      }
    }
  }
  return null;
}

export function getMidweekDefaultPickupLabel(settings: UserSettings): string {
  const midweekDays: WeekdayKey[] = ['tuesday', 'wednesday', 'thursday', 'friday'];
  const pickupTimes = midweekDays
    .map((dayKey) => getDaySchedule(settings, dayKey))
    .filter((d) => d.pickup.enabled && isValidTimeString(d.pickup.time))
    .map((d) => d.pickup.time);

  if (pickupTimes.length === 0) {
    return settings.afternoon_end || DEFAULT_SETTINGS.afternoon_end;
  }

  const unique = Array.from(new Set(pickupTimes));
  if (unique.length === 1) {
    return unique[0]!;
  }
  return unique.sort()[0]!;
}
