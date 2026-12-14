import type {
  NightGuardPhase,
  NightGuardSettings,
  NightGuardStatus,
  NightLogEntry,
  NightOverrideDuration,
  NightSlipTrigger,
  NightWeekDayCell,
  NightWeekSummary,
  WeekdayIndex,
} from '../types';
import { HEBREW_WEEKDAY_SHORT } from './constants';
import { formatTime24h, parseTimeToMinutes } from './dateUtils';

const TIME_24H_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DOMAIN_REGEX = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const SAFE_APP_NAME_REGEX = /^[a-zA-Z0-9 ._\-()+]+$/;

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function formatLocalDateIsoFromDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function shiftLocalDays(date: Date, deltaDays: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + deltaDays,
  );
}

export function computeOverrideUntilIso(
  now: Date,
  mode: NightOverrideDuration,
  unlockTime: string,
): string {
  if (mode === 'one_hour') {
    return new Date(now.getTime() + 60 * 60_000).toISOString();
  }

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const unlockMin = parseTimeToMinutes(unlockTime);
  const targetDay =
    nowMin < unlockMin
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : shiftLocalDays(now, 1);

  const unlockDate = new Date(
    targetDay.getFullYear(),
    targetDay.getMonth(),
    targetDay.getDate(),
    Math.floor(unlockMin / 60),
    unlockMin % 60,
    0,
    0,
  );
  return unlockDate.toISOString();
}

export function resolveNightGuardStatus(
  now: Date,
  config: NightGuardSettings,
  morningPeakStart = '08:30',
): NightGuardStatus {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const warningMin = parseTimeToMinutes(config.warning_time);
  const lockMin = parseTimeToMinutes(config.lock_time);
  const sleepMin = parseTimeToMinutes(config.sleep_time);
  const unlockMin = parseTimeToMinutes(config.unlock_time);

  const crossesMidnight = unlockMin < warningMin;
  const inYesterdayTail = crossesMidnight && nowMin < unlockMin;

  const effectiveDate = inYesterdayTail
    ? shiftLocalDays(now, -1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const effectiveWeekday = effectiveDate.getDay() as WeekdayIndex;
  const adjustedNowMin = inYesterdayTail ? nowMin + 1440 : nowMin;

  const normLock = lockMin < warningMin ? lockMin + 1440 : lockMin;
  const normSleep = sleepMin < warningMin ? sleepMin + 1440 : sleepMin;
  const normUnlock = unlockMin <= warningMin ? unlockMin + 1440 : unlockMin;

  const isActiveNight =
    config.enabled && config.active_days.includes(effectiveWeekday);

  const morningMin = parseTimeToMinutes(morningPeakStart);
  const diffToMorningMin =
    nowMin < morningMin ? morningMin - nowMin : 1440 - nowMin + morningMin;
  const hoursUntilMorningPeak = Math.round((diffToMorningMin / 60) * 10) / 10;

  const overrideMs = config.active_override_until
    ? new Date(config.active_override_until).getTime()
    : Number.NaN;
  const isOverrideActive =
    config.enabled &&
    Number.isFinite(overrideMs) &&
    overrideMs > now.getTime();

  if (isOverrideActive && config.active_override_until) {
    return {
      phase: 'daytime',
      night_date: formatLocalDateIsoFromDate(effectiveDate),
      effective_weekday: effectiveWeekday,
      is_active_night: isActiveNight,
      is_override_active: true,
      override_until_iso: config.active_override_until,
      minutes_until_next_stage: Math.max(
        1,
        Math.ceil((overrideMs - now.getTime()) / 60_000),
      ),
      next_stage_label: `שומר הלילה מושהה זמנית עד ${formatTime24h(config.active_override_until)}`,
      hours_until_morning_peak: hoursUntilMorningPeak,
    };
  }

  let phase: NightGuardPhase = 'daytime';
  if (isActiveNight) {
    if (adjustedNowMin >= normSleep && adjustedNowMin < normUnlock) {
      phase = 'sleep';
    } else if (adjustedNowMin >= normLock && adjustedNowMin < normUnlock) {
      phase = 'locked';
    } else if (adjustedNowMin >= warningMin && adjustedNowMin < normUnlock) {
      phase = 'warning';
    }
  }

  let minutesUntilNextStage: number | null = null;
  let nextStageLabel = '';

  if (!config.enabled) {
    nextStageLabel = 'שומר הלילה כבוי';
  } else if (!isActiveNight) {
    nextStageLabel = 'לילה ללא נעילה מתוזמנת';
  } else if (phase === 'daytime' && adjustedNowMin < warningMin) {
    minutesUntilNextStage = warningMin - adjustedNowMin;
    nextStageLabel = `אזהרת נחיתה ב-${config.warning_time}`;
  } else if (phase === 'warning') {
    minutesUntilNextStage = Math.max(0, normLock - adjustedNowMin);
    nextStageLabel = `נעילת Safari ואפליקציות ב-${config.lock_time}`;
  } else if (phase === 'locked') {
    minutesUntilNextStage = Math.max(0, normSleep - adjustedNowMin);
    nextStageLabel = config.enable_forced_sleep
      ? `הרדמת Mac ב-${config.sleep_time}`
      : `שחרור ב-${config.unlock_time}`;
  } else if (phase === 'sleep') {
    minutesUntilNextStage = Math.max(0, normUnlock - adjustedNowMin);
    nextStageLabel = `פתיחה אוטומטית ב-${config.unlock_time}`;
  }

  return {
    phase,
    night_date: formatLocalDateIsoFromDate(effectiveDate),
    effective_weekday: effectiveWeekday,
    is_active_night: isActiveNight,
    is_override_active: false,
    override_until_iso: null,
    minutes_until_next_stage: minutesUntilNextStage,
    next_stage_label: nextStageLabel,
    hours_until_morning_peak: hoursUntilMorningPeak,
  };
}

export function validateNightGuardSettings(
  config: NightGuardSettings,
): string | null {
  if (
    !TIME_24H_REGEX.test(config.warning_time) ||
    !TIME_24H_REGEX.test(config.lock_time) ||
    !TIME_24H_REGEX.test(config.sleep_time) ||
    !TIME_24H_REGEX.test(config.unlock_time)
  ) {
    return 'יש להזין שעות תקינות בפורמט 24 שעות (למשל 23:00).';
  }

  if (config.enabled && config.active_days.length === 0) {
    return 'יש לבחור לפחות יום אחד בשבוע שבו שומר הלילה פעיל.';
  }

  if (
    !Number.isFinite(config.repeat_interval_minutes) ||
    config.repeat_interval_minutes < 5 ||
    config.repeat_interval_minutes > 60
  ) {
    return 'מרווח החזרה להרדמה חייב להיות בין 5 ל-60 דקות.';
  }

  const warningMin = parseTimeToMinutes(config.warning_time);
  const lockMin = parseTimeToMinutes(config.lock_time);
  const sleepMin = parseTimeToMinutes(config.sleep_time);
  const unlockMin = parseTimeToMinutes(config.unlock_time);

  const normLock = lockMin < warningMin ? lockMin + 1440 : lockMin;
  const normSleep = sleepMin < warningMin ? sleepMin + 1440 : sleepMin;
  const normUnlock = unlockMin <= warningMin ? unlockMin + 1440 : unlockMin;

  if (!(warningMin < normLock && normLock <= normSleep && normSleep < normUnlock)) {
    return 'סדר הזמנים חייב להיות: התראת נחיתה ← נעילת אתרים ← הרדמת Mac ← פתיחה בבוקר.';
  }

  return null;
}

export function normalizeDomainInput(raw: string): string | null {
  let candidate = raw.trim().toLowerCase();
  if (!candidate) {
    return null;
  }

  candidate = candidate.replace(/^https?:\/\//, '');
  candidate = candidate.replace(/^\/\//, '');
  candidate = candidate.split('/')[0] ?? '';
  candidate = candidate.split('?')[0] ?? '';
  candidate = candidate.split('#')[0] ?? '';
  candidate = candidate.split(':')[0] ?? '';
  candidate = candidate.replace(/^www\./, '').trim();

  if (!candidate || candidate.length > 253 || candidate.includes('..')) {
    return null;
  }
  if (!DOMAIN_REGEX.test(candidate)) {
    return null;
  }

  return candidate;
}

export function sanitizeAppName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 64) {
    return null;
  }
  if (/["'`$\\\n\r;|&<>]/.test(trimmed)) {
    return null;
  }
  if (!SAFE_APP_NAME_REGEX.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function getWeekNightSummary(
  nightLogs: NightLogEntry[],
  activeDays: WeekdayIndex[],
  now: Date = new Date(),
): NightWeekSummary {
  const todayIso = formatLocalDateIsoFromDate(now);
  const currentSunday = shiftLocalDays(now, -now.getDay());
  const logByDate = new Map<string, NightLogEntry>();
  for (const log of nightLogs) {
    logByDate.set(log.night_date, log);
  }

  const displayDays: WeekdayIndex[] =
    activeDays.length > 0
      ? (Array.from(new Set(activeDays)).sort((a, b) => a - b) as WeekdayIndex[])
      : [0, 1, 2, 3, 4];

  const cells: NightWeekDayCell[] = displayDays.map((weekday) => {
    const date = shiftLocalDays(currentSunday, weekday);
    const dateIso = formatLocalDateIsoFromDate(date);
    return {
      date_iso: dateIso,
      weekday,
      short_label: HEBREW_WEEKDAY_SHORT[weekday],
      is_active_day: activeDays.includes(weekday),
      is_today_night: dateIso === todayIso,
      is_future: dateIso > todayIso,
      log: logByDate.get(dateIso) ?? null,
    };
  });

  const onTimeCount = cells.filter((c) => c.log?.status === 'on_time').length;
  const totalLoggedCount = cells.filter((c) => c.log !== null).length;

  const sortedDesc = [...nightLogs]
    .filter((entry) => entry.night_date <= todayIso)
    .sort((a, b) => b.night_date.localeCompare(a.night_date));

  let currentStreak = 0;
  for (const entry of sortedDesc) {
    if (entry.status === 'on_time') {
      currentStreak += 1;
    } else {
      break;
    }
  }

  const cutoffIso = formatLocalDateIsoFromDate(shiftLocalDays(now, -14));
  const triggerCounts = new Map<NightSlipTrigger, number>();
  for (const entry of nightLogs) {
    if (
      entry.night_date >= cutoffIso &&
      entry.night_date <= todayIso &&
      entry.status !== 'on_time' &&
      entry.trigger
    ) {
      triggerCounts.set(entry.trigger, (triggerCounts.get(entry.trigger) ?? 0) + 1);
    }
  }

  let topTrigger: { trigger: NightSlipTrigger; count: number } | null = null;
  for (const [trigger, count] of triggerCounts.entries()) {
    if (!topTrigger || count > topTrigger.count) {
      topTrigger = { trigger, count };
    }
  }

  return {
    cells,
    on_time_count: onTimeCount,
    total_logged_count: totalLoggedCount,
    current_streak: currentStreak,
    top_trigger: topTrigger,
  };
}

export function isMidweekDay(now: Date = new Date()): boolean {
  const day = now.getDay();
  return day >= 2 && day <= 4;
}
