import { describe, expect, it } from 'vitest';
import { cloneDefaultNightGuardSettings, DEFAULT_USER_ID } from '../lib/constants';
import {
  computeOverrideUntilIso,
  getWeekNightSummary,
  isMidweekDay,
  normalizeDomainInput,
  resolveNightGuardStatus,
  sanitizeAppName,
  validateNightGuardSettings,
} from '../lib/nightGuardEngine';
import { validateAppSnapshot } from '../services/localStorageRepository';
import type { NightLogEntry } from '../types';

function makeLocalDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

describe('nightGuardEngine', () => {
  it('resolves all night guard phases across midnight properly', () => {
    const config = cloneDefaultNightGuardSettings();
    // 2026-12-13 is Sunday (day 0, active night)
    expect(
      resolveNightGuardStatus(makeLocalDate(2026, 12, 13, 21, 30), config).phase,
    ).toBe('daytime');

    const atWarning = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 13, 23, 0),
      config,
    );
    expect(atWarning.phase).toBe('warning');
    expect(atWarning.night_date).toBe('2026-12-13');
    expect(atWarning.minutes_until_next_stage).toBe(15);

    const atLocked = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 13, 23, 15),
      config,
    );
    expect(atLocked.phase).toBe('locked');
    expect(atLocked.night_date).toBe('2026-12-13');
    expect(atLocked.minutes_until_next_stage).toBe(15);

    const atSleep = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 13, 23, 30),
      config,
    );
    expect(atSleep.phase).toBe('sleep');
    expect(atSleep.night_date).toBe('2026-12-13');
    expect(atSleep.hours_until_morning_peak).toBe(9);

    // 2026-12-14 01:30 AM belongs to Sunday night (2026-12-13)
    const afterMidnight = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 14, 1, 30),
      config,
    );
    expect(afterMidnight.phase).toBe('sleep');
    expect(afterMidnight.night_date).toBe('2026-12-13');
    expect(afterMidnight.effective_weekday).toBe(0);
    expect(afterMidnight.hours_until_morning_peak).toBe(7);

    // 2026-12-14 06:30 AM unlocks back to daytime
    const atUnlock = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 14, 6, 30),
      config,
    );
    expect(atUnlock.phase).toBe('daytime');
    expect(atUnlock.night_date).toBe('2026-12-14');
  });

  it('handles Thursday->Friday active tail and Saturday->Sunday inactive tail accurately', () => {
    const config = cloneDefaultNightGuardSettings();

    // 2026-12-18 is Friday (day 5, inactive), 01:00 belongs to Thursday night (day 4, active)
    const thuNightAfterMidnight = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 18, 1, 0),
      config,
    );
    expect(thuNightAfterMidnight.effective_weekday).toBe(4);
    expect(thuNightAfterMidnight.night_date).toBe('2026-12-17');
    expect(thuNightAfterMidnight.is_active_night).toBe(true);
    expect(thuNightAfterMidnight.phase).toBe('sleep');

    // 2026-12-20 is Sunday (day 0, active), 01:00 belongs to Saturday night (day 6, inactive)
    const satNightAfterMidnight = resolveNightGuardStatus(
      makeLocalDate(2026, 12, 20, 1, 0),
      config,
    );
    expect(satNightAfterMidnight.effective_weekday).toBe(6);
    expect(satNightAfterMidnight.night_date).toBe('2026-12-19');
    expect(satNightAfterMidnight.is_active_night).toBe(false);
    expect(satNightAfterMidnight.phase).toBe('daytime');
  });

  it('normalizes domains and sanitizes app names rejecting injection attempts', () => {
    expect(normalizeDomainInput('https://www.YouTube.com/watch?v=123')).toBe(
      'youtube.com',
    );
    expect(normalizeDomainInput('m.youtube.com')).toBe('m.youtube.com');
    expect(normalizeDomainInput('youtu.be/abc')).toBe('youtu.be');
    expect(normalizeDomainInput('not a domain')).toBeNull();
    expect(normalizeDomainInput('youtube.com;rm -rf /')).toBeNull();

    expect(sanitizeAppName('  QuickTime Player  ')).toBe('QuickTime Player');
    expect(sanitizeAppName('IINA')).toBe('IINA');
    expect(sanitizeAppName('Steam"; do shell script "whoami')).toBeNull();
    expect(sanitizeAppName('$(whoami)')).toBeNull();
    expect(sanitizeAppName('App`id`')).toBeNull();
    expect(sanitizeAppName('')).toBeNull();
  });

  it('validates NightGuardSettings schedule ordering and interval bounds', () => {
    const valid = cloneDefaultNightGuardSettings();
    expect(validateNightGuardSettings(valid)).toBeNull();

    expect(
      validateNightGuardSettings({
        ...valid,
        active_days: [],
      }),
    ).toBeTruthy();

    expect(
      validateNightGuardSettings({
        ...valid,
        warning_time: '23:20',
        lock_time: '23:15',
      }),
    ).toBeTruthy();

    expect(
      validateNightGuardSettings({
        ...valid,
        sleep_time: '23:10',
      }),
    ).toBeTruthy();

    expect(
      validateNightGuardSettings({
        ...valid,
        repeat_interval_minutes: 2,
      }),
    ).toBeTruthy();
  });

  it('computes weekly summary, streak, top trigger, and midweek detection', () => {
    // 2026-12-16 is Wednesday (day 3)
    const wed = makeLocalDate(2026, 12, 16, 14, 0);
    expect(isMidweekDay(wed)).toBe(true);
    expect(isMidweekDay(makeLocalDate(2026, 12, 13, 14, 0))).toBe(false);

    const logs: NightLogEntry[] = [
      {
        night_date: '2026-12-15',
        status: 'on_time',
        closed_at: '2026-12-15T23:10:00Z',
      },
      {
        night_date: '2026-12-14',
        status: 'on_time',
        closed_at: '2026-12-14T23:12:00Z',
      },
      {
        night_date: '2026-12-13',
        status: 'minor_slip',
        closed_at: '2026-12-13T23:45:00Z',
        trigger: 'youtube',
      },
      {
        night_date: '2026-12-10',
        status: 'late_night',
        closed_at: '2026-12-10T01:00:00Z',
        trigger: 'youtube',
      },
      {
        night_date: '2026-12-09',
        status: 'minor_slip',
        closed_at: '2026-12-09T23:40:00Z',
        trigger: 'local_series',
      },
    ];

    const summary = getWeekNightSummary(logs, [0, 1, 2, 3, 4], wed);
    expect(summary.cells).toHaveLength(5);
    expect(summary.on_time_count).toBe(2);
    expect(summary.total_logged_count).toBe(3);
    expect(summary.current_streak).toBe(2);
    expect(summary.top_trigger).toEqual({ trigger: 'youtube', count: 2 });
  });

  it('keeps backward compatibility for legacy localStorage snapshots missing night_guard and nightLogs', () => {
    const legacySnapshot = {
      settings: {
        user_id: DEFAULT_USER_ID,
        morning_peak_start: '08:30',
        morning_peak_end: '13:00',
        afternoon_end: '19:00',
        daily_home_errands_cap_minutes: 30,
        selected_calendar_ids: ['primary'],
        write_calendar_id: null,
      },
      activeSprint: null,
      tasks: [],
      templates: [],
      parkingLot: [],
      focusSessions: [],
      activeFocusSession: null,
      externalEvents: [],
    };

    const validated = validateAppSnapshot(legacySnapshot);
    expect(validated).not.toBeNull();
    expect(validated?.nightLogs).toEqual([]);
    expect(validated?.settings.night_guard.warning_time).toBe('23:00');
    expect(validated?.settings.night_guard.lock_time).toBe('23:15');
    expect(validated?.settings.night_guard.sleep_time).toBe('23:30');
    expect(validated?.settings.night_guard.blocked_domains).not.toContain(
      'netflix.com',
    );
    expect(validated?.settings.night_guard.override_password_salt).toBeNull();
    expect(validated?.settings.night_guard.override_password_hash).toBeNull();
    expect(validated?.settings.night_guard.active_override_until).toBeNull();
  });

  it('computes override durations accurately across midnight and rest_of_night boundaries', () => {
    // 2026-12-13 23:20 -> one_hour = 2026-12-14 00:20 local time
    const beforeMidnight = makeLocalDate(2026, 12, 13, 23, 20);
    const oneHourIso = computeOverrideUntilIso(beforeMidnight, 'one_hour', '06:30');
    const oneHourDate = new Date(oneHourIso);
    expect(oneHourDate.getTime() - beforeMidnight.getTime()).toBe(60 * 60 * 1000);

    // rest_of_night before midnight -> next day at 06:30 local time
    const restBeforeMidnight = new Date(
      computeOverrideUntilIso(beforeMidnight, 'rest_of_night', '06:30'),
    );
    expect(restBeforeMidnight.getFullYear()).toBe(2026);
    expect(restBeforeMidnight.getMonth()).toBe(11);
    expect(restBeforeMidnight.getDate()).toBe(14);
    expect(restBeforeMidnight.getHours()).toBe(6);
    expect(restBeforeMidnight.getMinutes()).toBe(30);

    // 2026-12-14 01:15 after midnight -> same day (Dec 14) at 06:30 local time
    const afterMidnight = makeLocalDate(2026, 12, 14, 1, 15);
    const restAfterMidnight = new Date(
      computeOverrideUntilIso(afterMidnight, 'rest_of_night', '06:30'),
    );
    expect(restAfterMidnight.getFullYear()).toBe(2026);
    expect(restAfterMidnight.getMonth()).toBe(11);
    expect(restAfterMidnight.getDate()).toBe(14);
    expect(restAfterMidnight.getHours()).toBe(6);
    expect(restAfterMidnight.getMinutes()).toBe(30);
  });

  it('resolves active and expired active_override_until timestamps accurately', () => {
    const now = makeLocalDate(2026, 12, 13, 23, 40);
    const futureUntil = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
    const expiredUntil = new Date(now.getTime() - 5 * 60 * 1000).toISOString();

    const activeStatus = resolveNightGuardStatus(now, {
      ...cloneDefaultNightGuardSettings(),
      active_override_until: futureUntil,
    });
    expect(activeStatus.phase).toBe('daytime');
    expect(activeStatus.is_override_active).toBe(true);
    expect(activeStatus.override_until_iso).toBe(futureUntil);

    const expiredStatus = resolveNightGuardStatus(now, {
      ...cloneDefaultNightGuardSettings(),
      active_override_until: expiredUntil,
    });
    expect(expiredStatus.phase).toBe('sleep');
    expect(expiredStatus.is_override_active).toBe(false);
    expect(expiredStatus.override_until_iso).toBeNull();

    const disabledStatus = resolveNightGuardStatus(now, {
      ...cloneDefaultNightGuardSettings(),
      enabled: false,
      active_override_until: futureUntil,
    });
    expect(disabledStatus.phase).toBe('daytime');
    expect(disabledStatus.is_override_active).toBe(false);
  });
});

