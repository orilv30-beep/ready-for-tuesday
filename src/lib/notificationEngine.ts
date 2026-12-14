import type {
  NotificationSettings,
  ReminderType,
  UserSettings,
  WeekdayIndex,
} from '../types';
import { NOTIFICATIONS_FIRED_STORAGE_KEY } from './backupService';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  WEEKDAY_ORDER,
} from './constants';
import { parseTimeToMinutes } from './dateUtils';
import { getDaySchedule } from './scheduleEngine';

export const DAYCARE_PICKUP_LEAD_MINUTES = 10;
export const DEFAULT_DUE_GRACE_MS = 2 * 60_000;
const FIRED_RETENTION_DAYS = 14;
const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ScheduledReminder {
  type: ReminderType;
  fireAt: Date;
  dateIso: string;
  fireKey: string;
  title: string;
  body: string;
  tag: string;
}

export type BrowserNotificationPermission =
  | 'default'
  | 'granted'
  | 'denied'
  | 'unsupported';

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

function formatLocalDateIso(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function isValidTime(value: string | undefined): value is string {
  return typeof value === 'string' && HHMM_REGEX.test(value.trim());
}

function buildLocalDateAtMinutes(baseDay: Date, totalMinutes: number): Date {
  const clamped = Math.max(0, Math.min(1439, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return new Date(
    baseDay.getFullYear(),
    baseDay.getMonth(),
    baseDay.getDate(),
    hours,
    minutes,
    0,
    0,
  );
}

function buildCandidatesForDay(
  settings: UserSettings,
  dayDate: Date,
): ScheduledReminder[] {
  const notif: NotificationSettings =
    settings.notifications ?? DEFAULT_NOTIFICATION_SETTINGS;
  const dateIso = formatLocalDateIso(dayDate);
  const weekdayIndex = dayDate.getDay() as WeekdayIndex;
  const weekdayKey = WEEKDAY_ORDER[weekdayIndex] ?? 'sunday';
  const candidates: ScheduledReminder[] = [];

  // 1. Daycare pickup (~10 minutes before each day's pickup time from per-day schedule)
  if (notif.daycare_pickup_enabled) {
    const daySchedule = getDaySchedule(settings, weekdayKey);
    if (daySchedule.pickup.enabled && isValidTime(daySchedule.pickup.time)) {
      const pickupMinutes = parseTimeToMinutes(daySchedule.pickup.time);
      const notifyMinutes = Math.max(
        0,
        pickupMinutes - DAYCARE_PICKUP_LEAD_MINUTES,
      );
      candidates.push({
        type: 'daycare_pickup',
        fireAt: buildLocalDateAtMinutes(dayDate, notifyMinutes),
        dateIso,
        fireKey: `daycare_pickup:${dateIso}`,
        title: 'איסוף מהגן בעוד 10 דקות',
        body: `איסוף מהגן בשעה ${daySchedule.pickup.time}. זמן לסגור משימות ולצאת.`,
        tag: `rft-pickup-${dateIso}`,
      });
    }
  }

  // 2. Motzash planning on Saturday night (default 20:00, editable)
  if (notif.motzash_planning_enabled && weekdayIndex === 6) {
    const timeStr = isValidTime(notif.motzash_planning_time)
      ? notif.motzash_planning_time.trim()
      : DEFAULT_NOTIFICATION_SETTINGS.motzash_planning_time;
    candidates.push({
      type: 'motzash_planning',
      fireAt: buildLocalDateAtMinutes(dayDate, parseTimeToMinutes(timeStr)),
      dateIso,
      fireKey: `motzash_planning:${dateIso}`,
      title: 'זמן תכנון מוצ"ש',
      body: 'בוא נתכנן את הספרינט של ראשון–שני וננעל משימת הזנקה.',
      tag: `rft-motzash-${dateIso}`,
    });
  }

  // 3. Night guard shutdown time (uses existing night_guard warning_time & active_days)
  if (
    notif.night_guard_enabled &&
    settings.night_guard.enabled &&
    settings.night_guard.active_days.includes(weekdayIndex)
  ) {
    const shutdownTime = isValidTime(settings.night_guard.warning_time)
      ? settings.night_guard.warning_time.trim()
      : '23:00';
    candidates.push({
      type: 'night_guard_shutdown',
      fireAt: buildLocalDateAtMinutes(
        dayDate,
        parseTimeToMinutes(shutdownTime),
      ),
      dateIso,
      fireKey: `night_guard_shutdown:${dateIso}`,
      title: 'זמן כיבוי — שומר הלילה',
      body: `שלב הנחיתה התחיל (${shutdownTime}). נעילה ב-${settings.night_guard.lock_time}.`,
      tag: `rft-night-guard-${dateIso}`,
    });
  }

  // 4. Optional focus-start reminder (daily at user-configured time)
  if (notif.focus_start_enabled) {
    const focusTime = isValidTime(notif.focus_start_time)
      ? notif.focus_start_time.trim()
      : DEFAULT_NOTIFICATION_SETTINGS.focus_start_time;
    candidates.push({
      type: 'focus_start',
      fireAt: buildLocalDateAtMinutes(dayDate, parseTimeToMinutes(focusTime)),
      dateIso,
      fireKey: `focus_start:${dateIso}`,
      title: 'זמן להתחיל פוקוס',
      body: 'פתח את משימת העוגן שלך והתחל בצעד הראשון (2 דקות).',
      tag: `rft-focus-start-${dateIso}`,
    });
  }

  return candidates;
}

/**
 * Computes all upcoming reminders over the next 8 days (strictly after `now`),
 * excluding any reminder keys that already fired.
 */
export function computeUpcomingReminders(
  settings: UserSettings,
  now: Date = new Date(),
  firedKeys: ReadonlySet<string> = new Set(),
): ScheduledReminder[] {
  const notif = settings.notifications ?? DEFAULT_NOTIFICATION_SETTINGS;
  if (!notif.enabled) {
    return [];
  }

  const nowMs = now.getTime();
  const upcoming: ScheduledReminder[] = [];

  for (let dayOffset = 0; dayOffset <= 7; dayOffset += 1) {
    const dayDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset,
    );
    const dayCandidates = buildCandidatesForDay(settings, dayDate);
    for (const candidate of dayCandidates) {
      if (firedKeys.has(candidate.fireKey)) {
        continue;
      }
      if (candidate.fireAt.getTime() > nowMs) {
        upcoming.push(candidate);
      }
    }
  }

  upcoming.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  return upcoming;
}

/**
 * Pure function that computes the single next reminder to schedule after `now`.
 */
export function computeNextReminder(
  settings: UserSettings,
  now: Date = new Date(),
  firedKeys: ReadonlySet<string> = new Set(),
): ScheduledReminder | null {
  const upcoming = computeUpcomingReminders(settings, now, firedKeys);
  return upcoming[0] ?? null;
}

/**
 * Finds reminders whose scheduled time has just arrived (within `graceWindowMs`)
 * and that have not yet fired. Handles slight background setTimeout throttling.
 */
export function findDueReminders(
  settings: UserSettings,
  now: Date = new Date(),
  firedKeys: ReadonlySet<string> = new Set(),
  graceWindowMs: number = DEFAULT_DUE_GRACE_MS,
): ScheduledReminder[] {
  const notif = settings.notifications ?? DEFAULT_NOTIFICATION_SETTINGS;
  if (!notif.enabled) {
    return [];
  }

  const nowMs = now.getTime();
  const due: ScheduledReminder[] = [];

  for (let dayOffset = -1; dayOffset <= 0; dayOffset += 1) {
    const dayDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset,
    );
    const dayCandidates = buildCandidatesForDay(settings, dayDate);
    for (const candidate of dayCandidates) {
      if (firedKeys.has(candidate.fireKey)) {
        continue;
      }
      const deltaMs = nowMs - candidate.fireAt.getTime();
      if (deltaMs >= 0 && deltaMs <= graceWindowMs) {
        due.push(candidate);
      }
    }
  }

  due.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  return due;
}

export function isNotificationApiSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (!isNotificationApiSupported()) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function isIosSafariNotStandalone(
  userAgent?: string,
  maxTouchPoints?: number,
  isStandalone?: boolean,
): boolean {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints =
    maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);

  const isIosDevice =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && touchPoints > 1);

  if (!isIosDevice) {
    return false;
  }

  if (typeof isStandalone === 'boolean') {
    return !isStandalone;
  }

  if (typeof window === 'undefined') {
    return false;
  }

  const navStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone,
  );
  const displayModeStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;

  return !(navStandalone || displayModeStandalone);
}

export function loadFiredReminderKeys(
  storage?: Storage,
  now: Date = new Date(),
): Set<string> {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return new Set();
  }
  try {
    const raw = targetStorage.getItem(NOTIFICATIONS_FIRED_STORAGE_KEY);
    if (!raw) {
      return new Set();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return new Set();
    }
    const cutoffMs = now.getTime() - FIRED_RETENTION_DAYS * 86_400_000;
    const result = new Set<string>();
    for (const [key, timestamp] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (typeof timestamp !== 'string') continue;
      const ms = new Date(timestamp).getTime();
      if (!Number.isNaN(ms) && ms >= cutoffMs) {
        result.add(key);
      }
    }
    return result;
  } catch {
    return new Set();
  }
}

export function markReminderFired(
  fireKey: string,
  storage?: Storage,
  now: Date = new Date(),
): void {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) {
    return;
  }
  try {
    const raw = targetStorage.getItem(NOTIFICATIONS_FIRED_STORAGE_KEY);
    const current: Record<string, string> = {};
    const cutoffMs = now.getTime() - FIRED_RETENTION_DAYS * 86_400_000;

    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, val] of Object.entries(
          parsed as Record<string, unknown>,
        )) {
          if (typeof val === 'string') {
            const ms = new Date(val).getTime();
            if (!Number.isNaN(ms) && ms >= cutoffMs) {
              current[key] = val;
            }
          }
        }
      }
    }

    current[fireKey] = now.toISOString();
    targetStorage.setItem(
      NOTIFICATIONS_FIRED_STORAGE_KEY,
      JSON.stringify(current),
    );
  } catch {
    // Non-fatal storage error
  }
}

export async function deliverLocalNotification(
  reminder: ScheduledReminder,
): Promise<boolean> {
  if (!isNotificationApiSupported()) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }

  const basePath = import.meta.env.BASE_URL || '/';
  const icon = `${basePath}icons/icon-192.png`;
  const options: NotificationOptions = {
    body: reminder.body,
    icon,
    tag: reminder.tag,
    dir: 'rtl',
    lang: 'he',
  };

  try {
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      typeof navigator.serviceWorker.getRegistration === 'function'
    ) {
      const existingReg = await navigator.serviceWorker.getRegistration();
      if (existingReg) {
        const readyReg = await navigator.serviceWorker.ready;
        if (typeof readyReg.showNotification === 'function') {
          await readyReg.showNotification(reminder.title, options);
          return true;
        }
      }
    }
  } catch {
    // Fall back to direct Notification API
  }

  try {
    new window.Notification(reminder.title, options);
    return true;
  } catch {
    return false;
  }
}
