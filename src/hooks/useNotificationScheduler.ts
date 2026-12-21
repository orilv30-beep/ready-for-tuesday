import { useEffect } from 'react';
import type { UserSettings } from '../types';
import {
  computeNextReminder,
  deliverLocalNotification,
  findDueReminders,
  getBrowserNotificationPermission,
  loadFiredReminderKeys,
  markReminderFired,
} from '../lib/notificationEngine';

const MAX_TIMEOUT_MS = 6 * 60 * 60 * 1000; // 6 hours

export function useNotificationScheduler(settings: UserSettings): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    let timerId: number | null = null;
    let cancelled = false;

    const clearScheduledTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
    };

    const evaluateAndSchedule = () => {
      if (cancelled) return;
      clearScheduledTimer();

      if (!settings.notifications?.enabled) {
        return;
      }
      if (getBrowserNotificationPermission() !== 'granted') {
        return;
      }

      const now = new Date();
      const firedKeys = loadFiredReminderKeys(window.localStorage, now);

      // 1. Fire any reminders that just became due (handles slight timer drift / tab wake)
      const due = findDueReminders(settings, now, firedKeys);
      for (const reminder of due) {
        markReminderFired(reminder.fireKey, window.localStorage, now);
        firedKeys.add(reminder.fireKey);
        void deliverLocalNotification(reminder);
      }

      // 2. Schedule next upcoming reminder
      const next = computeNextReminder(settings, now, firedKeys);
      if (!next) {
        return;
      }

      const rawDelay = Math.max(0, next.fireAt.getTime() - Date.now());
      const delay = Math.min(rawDelay, MAX_TIMEOUT_MS);

      timerId = window.setTimeout(() => {
        timerId = null;
        evaluateAndSchedule();
      }, delay + 50);
    };

    evaluateAndSchedule();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        evaluateAndSchedule();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    document.addEventListener('resume', evaluateAndSchedule);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', evaluateAndSchedule);

    return () => {
      cancelled = true;
      clearScheduledTimer();
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      document.removeEventListener('resume', evaluateAndSchedule);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', evaluateAndSchedule);
    };
  }, [
    settings,
    settings.notifications,
    settings.weekly_schedule,
    settings.night_guard,
  ]);
}
