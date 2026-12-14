import { parseTimeToMinutes } from './dateUtils';

export interface TimelineNowIndicator {
  hour: number;
  minute: number;
  timeLabel: string;
  /** אחוז אנכי בתוך שורת השעה (0–100) */
  minutePercent: number;
}

function pad2(value: number): string {
  return String(Math.floor(value)).padStart(2, '0');
}

export function getLocalDateIso(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * בודק האם תאריך בפורמט YYYY-MM-DD (או ISO) תואם לתאריך המקומי של היום.
 */
export function isIsoDateToday(dateIso: string, now: Date = new Date()): boolean {
  if (!dateIso || dateIso.length < 10) {
    return false;
  }
  return dateIso.slice(0, 10) === getLocalDateIso(now);
}

/**
 * מחזיר את פרטי קו "עכשיו" עבור ציר הזמן רק כאשר היום המוצג הוא היום.
 */
export function getTimelineNowIndicator(
  selectedDateIso: string,
  now: Date = new Date(),
): TimelineNowIndicator | null {
  if (!isIsoDateToday(selectedDateIso, now)) {
    return null;
  }
  const hour = now.getHours();
  const minute = now.getMinutes();
  const timeLabel = `${pad2(hour)}:${pad2(minute)}`;
  const minutePercent = Math.round((minute / 60) * 100);
  return { hour, minute, timeLabel, minutePercent };
}

/**
 * מחשב את טווח השעות המוצג בציר הזמן היומי, כולל השעה הנוכחית כשהיום הוא היום.
 */
export function computeTimelineHours(params: {
  eventHours: number[];
  afternoonEnd: string;
  nowHour?: number | null;
}): number[] {
  const { eventHours, afternoonEnd, nowHour } = params;
  const endMinute = Math.max(17 * 60, parseTimeToMinutes(afternoonEnd));
  const candidates =
    nowHour !== undefined && nowHour !== null
      ? [...eventHours, nowHour]
      : [...eventHours];

  const firstHour = Math.max(0, Math.min(8, ...candidates));
  const lastHour = Math.min(
    23,
    Math.max(Math.min(22, Math.ceil(endMinute / 60)), ...candidates),
  );

  const hours: number[] = [];
  for (let h = firstHour; h <= lastHour; h += 1) {
    hours.push(h);
  }
  return hours;
}

/**
 * מחזיר כמה מילישניות נותרו עד תחילת הדקה הבאה (לעדכון מדויק מדי דקה).
 */
export function getMsUntilNextMinute(now: Date = new Date()): number {
  const elapsedMsInMinute = now.getSeconds() * 1000 + now.getMilliseconds();
  const remaining = 60_000 - elapsedMsInMinute;
  return remaining > 0 ? remaining : 60_000;
}
