import type { MidweekDayKey, SprintDayKey } from '../types';

const HEBREW_WEEKDAYS = [
  'יום ראשון',
  'יום שני',
  'יום שלישי',
  'יום רביעי',
  'יום חמישי',
  'יום שישי',
  'שבת',
] as const;

const HEBREW_MONTHS = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
] as const;

const MIDWEEK_DAY_OFFSET: Record<MidweekDayKey, number> = {
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
};

function pad2(value: number): string {
  return String(Math.floor(value)).padStart(2, '0');
}

function formatLocalDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateParts(dateIso: string): [number, number, number] {
  const datePart = dateIso.slice(0, 10);
  const parts = datePart.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  return [year, month, day];
}

export function getUpcomingSundayIso(fromDate: Date = new Date()): string {
  const local = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate(),
  );
  const dayOfWeek = local.getDay();
  // On Sunday (0) and Monday (1), stay on the current sprint's Sunday.
  // From Tuesday (2) through Saturday (6), advance to next week's Sunday.
  const daysDelta =
    dayOfWeek === 0 ? 0 : dayOfWeek === 1 ? -1 : 7 - dayOfWeek;
  local.setDate(local.getDate() + daysDelta);
  return formatLocalDateIso(local);
}

export function getCurrentWeekSundayIso(fromDate: Date = new Date()): string {
  const local = new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate(),
  );
  const dayOfWeek = local.getDay();
  if (dayOfWeek === 6) {
    local.setDate(local.getDate() + 1);
  } else {
    local.setDate(local.getDate() - dayOfWeek);
  }
  return formatLocalDateIso(local);
}

export function getSprintDayDateIso(
  weekStartSundayIso: string,
  day: SprintDayKey,
): string {
  const [year, month, dayNum] = parseDateParts(weekStartSundayIso);
  const offset = day === 'monday' ? 1 : 0;
  const utcDate = new Date(Date.UTC(year, month - 1, dayNum + offset));
  return `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(utcDate.getUTCDate())}`;
}

export function getMidweekDayDateIso(
  weekStartSundayIso: string,
  day: MidweekDayKey,
): string {
  const [year, month, dayNum] = parseDateParts(weekStartSundayIso);
  const offset = MIDWEEK_DAY_OFFSET[day];
  const utcDate = new Date(Date.UTC(year, month - 1, dayNum + offset));
  return `${utcDate.getUTCFullYear()}-${pad2(utcDate.getUTCMonth() + 1)}-${pad2(utcDate.getUTCDate())}`;
}

export function getEventLocalDateIso(isoDateTime: string): string {
  if (
    /^\d{4}-\d{2}-\d{2}T/.test(isoDateTime) &&
    !isoDateTime.endsWith('Z') &&
    !/[+-]\d{2}:\d{2}$/.test(isoDateTime)
  ) {
    return isoDateTime.slice(0, 10);
  }
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) {
    return isoDateTime.slice(0, 10);
  }
  return formatLocalDateIso(date);
}

export function getTodaySprintDayKey(now: Date = new Date()): SprintDayKey {
  return now.getDay() === 1 ? 'monday' : 'sunday';
}

export function isMidweekDay(now: Date = new Date()): boolean {
  const day = now.getDay();
  return day >= 2 && day <= 5;
}

export function getDefaultMidweekDayKey(
  now: Date = new Date(),
): MidweekDayKey {
  switch (now.getDay()) {
    case 3:
      return 'wednesday';
    case 4:
      return 'thursday';
    case 5:
      return 'friday';
    default:
      return 'tuesday';
  }
}

export function formatHebrewFullDate(isoDateOrDateTime: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDateOrDateTime)) {
    const [year, month, day] = parseDateParts(isoDateOrDateTime);
    const date = new Date(year, month - 1, day);
    const weekday = HEBREW_WEEKDAYS[date.getDay()] ?? '';
    const monthName = HEBREW_MONTHS[date.getMonth()] ?? '';
    return `${weekday}, ${date.getDate()} ב${monthName}`;
  }

  const parsed = new Date(isoDateOrDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoDateOrDateTime;
  }
  const weekday = HEBREW_WEEKDAYS[parsed.getDay()] ?? '';
  const monthName = HEBREW_MONTHS[parsed.getMonth()] ?? '';
  return `${weekday}, ${parsed.getDate()} ב${monthName}`;
}

export function formatMinutesAsHoursHebrew(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded === 0) {
    return "0 דק'";
  }
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);

  if (abs < 60) {
    return `${sign}${abs} דק'`;
  }
  if (abs === 60) {
    return `${sign}שעה אחת`;
  }
  if (abs % 30 === 0) {
    const hours = abs / 60;
    const formatted = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
    return `${sign}${formatted} שעות`;
  }
  const wholeHours = Math.floor(abs / 60);
  const remMinutes = abs % 60;
  const hoursPart = wholeHours === 1 ? 'שעה' : `${wholeHours} שעות`;
  return `${sign}${hoursPart} ו-${remMinutes} דק'`;
}

export function formatDurationShort(minutes: number): string {
  return `${Math.max(0, Math.round(minutes))} דק'`;
}

export function formatTime24h(isoDateTime: string): string {
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    const timeMatch = /T(\d{2}:\d{2})/.exec(isoDateTime);
    return timeMatch?.[1] ?? '00:00';
  }
  return `${pad2(parsed.getHours())}:${pad2(parsed.getMinutes())}`;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

export function parseTimeToMinutes(hhmm: string): number {
  const parts = hhmm.trim().split(':');
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return 0;
  }
  return Math.max(0, Math.min(23, Math.floor(hours))) * 60 +
    Math.max(0, Math.min(59, Math.floor(minutes)));
}

export function minutesToTimeString(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${pad2(hours)}:${pad2(minutes)}`;
}

export function combineDateAndTimeIso(dateIso: string, hhmm: string): string {
  const datePart = dateIso.slice(0, 10);
  const normalizedTime = minutesToTimeString(parseTimeToMinutes(hhmm));
  return `${datePart}T${normalizedTime}:00`;
}

export function addMinutesToIso(isoDateTime: string, minutes: number): string {
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoDateTime;
  }
  const updated = new Date(parsed.getTime() + minutes * 60_000);
  if (isoDateTime.endsWith('Z')) {
    return updated.toISOString();
  }
  return `${formatLocalDateIso(updated)}T${pad2(updated.getHours())}:${pad2(updated.getMinutes())}:${pad2(updated.getSeconds())}`;
}

export function intervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): boolean {
  return Math.min(endA, endB) > Math.max(startA, startB);
}

/**
 * מחזיר את משך החפיפה בדקות עבור שני מקטעי זמן במילישניות (epoch ms).
 */
export function getOverlapMinutes(
  startA: number,
  endA: number,
  startB: number,
  endB: number,
): number {
  const overlapMs = Math.max(0, Math.min(endA, endB) - Math.max(startA, startB));
  return Math.round(overlapMs / 60_000);
}

export function formatRelativeSyncTimeHebrew(
  isoTimestamp: string | null,
): string {
  if (!isoTimestamp) {
    return 'טרם סונכרן';
  }
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return 'טרם סונכרן';
  }
  const diffMinutes = Math.max(
    0,
    Math.floor((Date.now() - parsed.getTime()) / 60_000),
  );
  if (diffMinutes < 1) {
    return 'עודכן כעת';
  }
  if (diffMinutes === 1) {
    return 'עודכן לפני דקה';
  }
  if (diffMinutes < 60) {
    return `עודכן לפני ${diffMinutes} דקות`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours === 1) {
    return 'עודכן לפני שעה';
  }
  if (diffHours < 24) {
    return `עודכן לפני ${diffHours} שעות`;
  }
  return `${formatHebrewFullDate(isoTimestamp)} ${formatTime24h(isoTimestamp)}`;
}

/**
 * מציג תווית "עודכן לאחרונה: <יום/שעה>" עבור אירועים שמורים מהיומן.
 */
export function formatLastUpdatedHebrew(
  isoTimestamp: string | null,
  now: Date = new Date(),
): string {
  if (!isoTimestamp) {
    return '';
  }
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const timeStr = formatTime24h(isoTimestamp);
  const parsedDateIso = formatLocalDateIso(parsed);
  const todayDateIso = formatLocalDateIso(now);

  if (parsedDateIso === todayDateIso) {
    return `עודכן לאחרונה: היום, ${timeStr}`;
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (parsedDateIso === formatLocalDateIso(yesterday)) {
    return `עודכן לאחרונה: אתמול, ${timeStr}`;
  }

  return `עודכן לאחרונה: ${formatHebrewFullDate(isoTimestamp)}, ${timeStr}`;
}

/**
 * מציג תווית "אירועים מהמטמון מ-<שעה>" (עם תאריך אם מיום קודם) עבור באנר חיבור מחדש.
 */
export function formatCachedEventsFromTimeHebrew(
  isoTimestamp: string | null,
  now: Date = new Date(),
): string {
  if (!isoTimestamp) {
    return '';
  }
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const timeStr = formatTime24h(isoTimestamp);
  const parsedDateIso = formatLocalDateIso(parsed);
  const todayDateIso = formatLocalDateIso(now);

  if (parsedDateIso === todayDateIso) {
    return `אירועים מהמטמון מ-${timeStr}`;
  }

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (parsedDateIso === formatLocalDateIso(yesterday)) {
    return `אירועים מהמטמון מ-${timeStr} (אתמול)`;
  }

  return `אירועים מהמטמון מ-${timeStr} (${formatHebrewFullDate(isoTimestamp)})`;
}
