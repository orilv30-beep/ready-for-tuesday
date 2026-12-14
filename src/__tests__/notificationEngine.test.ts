import { describe, expect, it } from 'vitest';
import {
  cloneDefaultNightGuardSettings,
  cloneDefaultNotificationSettings,
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
} from '../lib/constants';
import {
  computeNextReminder,
  findDueReminders,
  isIosSafariNotStandalone,
  loadFiredReminderKeys,
  markReminderFired,
} from '../lib/notificationEngine';
import type { UserSettings } from '../types';

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    weekly_schedule: cloneDefaultWeeklySchedule(),
    night_guard: cloneDefaultNightGuardSettings(),
    notifications: {
      ...cloneDefaultNotificationSettings(),
      enabled: true,
    },
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('notificationEngine', () => {
  it('returns null when notifications master toggle is disabled', () => {
    const settings = makeSettings({
      notifications: {
        ...cloneDefaultNotificationSettings(),
        enabled: false,
      },
    });
    const now = new Date(2026, 11, 14, 10, 0, 0); // Monday 10:00
    expect(computeNextReminder(settings, now)).toBeNull();
  });

  it('schedules daycare pickup 10 minutes before the specific day pickup time from per-day schedule', () => {
    const schedule = cloneDefaultWeeklySchedule();
    schedule.monday.pickup = { enabled: true, time: '16:15' };
    schedule.tuesday.pickup = { enabled: true, time: '15:30' };

    const settings = makeSettings({
      weekly_schedule: schedule,
      notifications: {
        ...cloneDefaultNotificationSettings(),
        enabled: true,
        daycare_pickup_enabled: true,
        motzash_planning_enabled: false,
        night_guard_enabled: false,
        focus_start_enabled: false,
      },
    });

    // Monday 2026-12-14 at 12:00 -> next pickup reminder at 16:05
    const monNoon = new Date(2026, 11, 14, 12, 0, 0);
    const monNext = computeNextReminder(settings, monNoon);
    expect(monNext?.type).toBe('daycare_pickup');
    expect(monNext?.dateIso).toBe('2026-12-14');
    expect(monNext?.fireAt.getHours()).toBe(16);
    expect(monNext?.fireAt.getMinutes()).toBe(5);

    // Monday 16:10 (after 16:05) -> advances to Tuesday 15:20
    const monLate = new Date(2026, 11, 14, 16, 10, 0);
    const tueNext = computeNextReminder(settings, monLate);
    expect(tueNext?.type).toBe('daycare_pickup');
    expect(tueNext?.dateIso).toBe('2026-12-15');
    expect(tueNext?.fireAt.getHours()).toBe(15);
    expect(tueNext?.fireAt.getMinutes()).toBe(20);
  });

  it('schedules Motzash planning only on Saturday at the configured editable time', () => {
    const settings = makeSettings({
      notifications: {
        ...cloneDefaultNotificationSettings(),
        enabled: true,
        daycare_pickup_enabled: false,
        motzash_planning_enabled: true,
        motzash_planning_time: '20:30',
        night_guard_enabled: false,
        focus_start_enabled: false,
      },
    });

    // Monday 2026-12-14 -> Saturday 2026-12-19 at 20:30
    const now = new Date(2026, 11, 14, 9, 0, 0);
    const next = computeNextReminder(settings, now);
    expect(next?.type).toBe('motzash_planning');
    expect(next?.dateIso).toBe('2026-12-19');
    expect(next?.fireAt.getDay()).toBe(6);
    expect(next?.fireAt.getHours()).toBe(20);
    expect(next?.fireAt.getMinutes()).toBe(30);
  });

  it('schedules night guard shutdown reminder on active days using night_guard warning_time', () => {
    const nightGuard = cloneDefaultNightGuardSettings();
    nightGuard.enabled = true;
    nightGuard.active_days = [0, 1, 2, 3, 4]; // Sun-Thu
    nightGuard.warning_time = '22:45';

    const settings = makeSettings({
      night_guard: nightGuard,
      notifications: {
        ...cloneDefaultNotificationSettings(),
        enabled: true,
        daycare_pickup_enabled: false,
        motzash_planning_enabled: false,
        night_guard_enabled: true,
        focus_start_enabled: false,
      },
    });

    // Friday 2026-12-18 at 10:00 (not an active night) -> skips Friday & Saturday, fires Sunday 2026-12-20 22:45
    const friday = new Date(2026, 11, 18, 10, 0, 0);
    const next = computeNextReminder(settings, friday);
    expect(next?.type).toBe('night_guard_shutdown');
    expect(next?.dateIso).toBe('2026-12-20');
    expect(next?.fireAt.getDay()).toBe(0);
    expect(next?.fireAt.getHours()).toBe(22);
    expect(next?.fireAt.getMinutes()).toBe(45);
  });

  it('supports optional focus-start reminder and avoids duplicate notifications via firedKeys', () => {
    const settings = makeSettings({
      notifications: {
        ...cloneDefaultNotificationSettings(),
        enabled: true,
        daycare_pickup_enabled: true,
        motzash_planning_enabled: false,
        night_guard_enabled: false,
        focus_start_enabled: true,
        focus_start_time: '08:30',
      },
    });

    const monMorning = new Date(2026, 11, 14, 8, 0, 0);
    const first = computeNextReminder(settings, monMorning);
    expect(first?.type).toBe('focus_start');
    expect(first?.fireKey).toBe('focus_start:2026-12-14');

    // Once marked fired in storage, next reminder skips focus_start for today and picks pickup
    const storage = createMemoryStorage();
    markReminderFired(first!.fireKey, storage, monMorning);
    const firedSet = loadFiredReminderKeys(storage, monMorning);

    const second = computeNextReminder(settings, monMorning, firedSet);
    expect(second?.type).toBe('daycare_pickup');
    expect(second?.dateIso).toBe('2026-12-14');
  });

  it('finds due reminders within grace window without firing already-sent keys', () => {
    const settings = makeSettings({
      notifications: {
        ...cloneDefaultNotificationSettings(),
        enabled: true,
        daycare_pickup_enabled: true,
        motzash_planning_enabled: false,
        night_guard_enabled: false,
        focus_start_enabled: false,
      },
    });

    // Monday pickup is 15:45 -> reminder at 15:35. At 15:36 (1 min late) it is due.
    const oneMinLate = new Date(2026, 11, 14, 15, 36, 0);
    const due = findDueReminders(settings, oneMinLate);
    expect(due).toHaveLength(1);
    expect(due[0]?.type).toBe('daycare_pickup');

    // If already fired, returns empty
    const fired = new Set([due[0]!.fireKey]);
    expect(findDueReminders(settings, oneMinLate, fired)).toHaveLength(0);

    // At 15:45 (10 min late, outside 2 min grace window), no longer due
    const tenMinLate = new Date(2026, 11, 14, 15, 45, 0);
    expect(findDueReminders(settings, tenMinLate)).toHaveLength(0);
  });

  it('detects iOS Safari not in standalone mode accurately', () => {
    const iphoneUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
    const macDesktopUa =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

    expect(isIosSafariNotStandalone(iphoneUa, 5, false)).toBe(true);
    expect(isIosSafariNotStandalone(iphoneUa, 5, true)).toBe(false);
    expect(isIosSafariNotStandalone(macDesktopUa, 0, false)).toBe(false);
    // iPadOS reports Macintosh + touch points > 1
    expect(isIosSafariNotStandalone(macDesktopUa, 5, false)).toBe(true);
    expect(isIosSafariNotStandalone(macDesktopUa, 5, true)).toBe(false);
  });
});
