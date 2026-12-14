import { describe, expect, it } from 'vitest';
import {
  calculateDayExternalBlockedMorningMinutes,
  calculateSprintCapacity,
} from '../lib/capacityEngine';
import {
  cloneDefaultNightGuardSettings,
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
  DEFAULT_USER_ID,
} from '../lib/constants';
import {
  buildScheduleBusyEventsForDate,
  calculateDayFreeWindows,
  normalizeWeeklySchedule,
  validateWeeklySchedule,
} from '../lib/scheduleEngine';
import {
  validateAppSnapshot,
  validateSettings,
} from '../services/localStorageRepository';
import type { UserSettings } from '../types';

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    weekly_schedule: cloneDefaultWeeklySchedule(),
    night_guard: cloneDefaultNightGuardSettings(),
    ...overrides,
  };
}

describe('per-day scheduleEngine', () => {
  it('excludes Tuesday school (08:00-14:00), pickup (15:45-16:15), and studies (16:30-21:30) from free hours', () => {
    const tuesdayIso = '2026-12-15';
    const settings = makeSettings();

    const fullDay = calculateDayFreeWindows({
      dateIso: tuesdayIso,
      settings,
      windowStart: '08:00',
      windowEnd: '22:00',
    });

    // Busy: 08:00-14:00 (school), 15:45-16:15 (pickup), 16:30-21:30 (studies)
    // Gap 16:15-16:30 is only 15 min (< 20 min min pocket), so excluded.
    // Free windows: 14:00-15:45 (105m) and 21:30-22:00 (30m)
    expect(
      fullDay.free_windows.map((w) => [w.start_time, w.end_time, w.duration_minutes]),
    ).toEqual([
      ['14:00', '15:45', 105],
      ['21:30', '22:00', 30],
    ]);

    // Within daytime/afternoon window (08:00-19:00), ONLY 14:00-15:45 (105m) is free
    const daytime = calculateDayFreeWindows({
      dateIso: tuesdayIso,
      settings,
      windowStart: '08:00',
      windowEnd: '19:00',
    });
    expect(
      daytime.free_windows.map((w) => [w.start_time, w.end_time, w.duration_minutes]),
    ).toEqual([['14:00', '15:45', 105]]);
    expect(daytime.total_free_minutes).toBe(105);
  });

  it('keeps Sunday free except for the 15:45-16:15 daycare pickup block', () => {
    const sundayIso = '2026-12-13';
    const settings = makeSettings();

    const busy = buildScheduleBusyEventsForDate(sundayIso, settings);
    expect(busy).toHaveLength(1);
    expect(busy[0]?.title).toBe('איסוף מהגן');
    expect(busy[0]?.start).toBe('2026-12-13T15:45:00');
    expect(busy[0]?.end).toBe('2026-12-13T16:15:00');

    const result = calculateDayFreeWindows({
      dateIso: sundayIso,
      settings,
      windowStart: '08:00',
      windowEnd: '19:00',
    });

    // Total 08:00-19:00 is 660 min; minus 30 min pickup = 630 min
    expect(
      result.free_windows.map((w) => [w.start_time, w.end_time, w.duration_minutes]),
    ).toEqual([
      ['08:00', '15:45', 465],
      ['16:15', '19:00', 165],
    ]);
    expect(result.total_free_minutes).toBe(630);

    // Morning peak (08:30-13:00) has 0 blocked minutes on Sunday
    expect(
      calculateDayExternalBlockedMorningMinutes(sundayIso, settings, []),
    ).toBe(0);
  });

  it('subtracts morning fixed recurring events or school blocks from sprint morning capacity', () => {
    const schedule = cloneDefaultWeeklySchedule();
    schedule.sunday.fixed_events.push({
      id: 'sun-fixed-1',
      title: 'טיפול בוקר קבוע',
      start: '09:00',
      end: '10:30',
    });

    const settings = makeSettings({ weekly_schedule: schedule });
    const capacity = calculateSprintCapacity({
      sprint: null,
      tasks: [],
      settings,
      externalEvents: [],
      days: ['sunday', 'monday'],
      weekStartDate: '2026-12-13',
    });

    expect(capacity.external_blocked_minutes).toBe(90);
    expect(capacity.morning_peak_available_minutes).toBe(540 - 90);
  });

  it('validates invalid school or fixed-event time ranges in Hebrew', () => {
    const valid = cloneDefaultWeeklySchedule();
    expect(validateWeeklySchedule(valid)).toBeNull();

    const badSchool = cloneDefaultWeeklySchedule();
    badSchool.wednesday.school = { enabled: true, start: '14:00', end: '08:00' };
    expect(validateWeeklySchedule(badSchool)).toContain('בית הספר');

    const badEvent = cloneDefaultWeeklySchedule();
    badEvent.tuesday.fixed_events[0] = {
      id: 'bad',
      title: 'לימודים',
      start: '21:30',
      end: '16:30',
    };
    expect(validateWeeklySchedule(badEvent)).toContain('לימודים');
  });
});

describe('legacy settings migration to per-day weekly_schedule', () => {
  it('migrates old settings object without weekly_schedule using 15:45 pickup (not legacy 15:30)', () => {
    const legacySettingsRaw = {
      user_id: DEFAULT_USER_ID,
      morning_peak_start: '08:30',
      morning_peak_end: '13:00',
      afternoon_end: '19:00',
      daily_home_errands_cap_minutes: 30,
      selected_calendar_ids: ['primary'],
      write_calendar_id: null,
      midweek_work_start: '08:00',
      midweek_pickup_time: '15:30',
      midweek_friday_end: '12:30',
      midweek_min_pocket_minutes: 20,
      // No weekly_schedule field!
    };

    const normalized = validateSettings(legacySettingsRaw);
    expect(normalized).not.toBeNull();

    const ws = normalized!.weekly_schedule;
    // Sunday & Monday: studio days (no school), pickup 15:45
    expect(ws.sunday.school.enabled).toBe(false);
    expect(ws.sunday.pickup).toEqual({ enabled: true, time: '15:45' });
    expect(ws.monday.school.enabled).toBe(false);
    expect(ws.monday.pickup).toEqual({ enabled: true, time: '15:45' });

    // Tuesday-Friday: school 08:00-14:00, pickup 15:45 (NOT 15:30!)
    for (const day of ['tuesday', 'wednesday', 'thursday', 'friday'] as const) {
      expect(ws[day].school).toEqual({
        enabled: true,
        start: '08:00',
        end: '14:00',
      });
      expect(ws[day].pickup).toEqual({ enabled: true, time: '15:45' });
    }

    // Tuesday evening studies 16:30-21:30
    expect(ws.tuesday.fixed_events).toEqual([
      {
        id: 'fixed-tue-studies',
        title: 'לימודים',
        start: '16:30',
        end: '21:30',
      },
    ]);

    // Saturday: no school, no pickup
    expect(ws.saturday.school.enabled).toBe(false);
    expect(ws.saturday.pickup.enabled).toBe(false);
  });

  it('never crashes on partial or corrupted weekly_schedule payloads', () => {
    const partialSchedule = normalizeWeeklySchedule({
      sunday: { pickup: { enabled: true, time: 'not-a-time' } },
      tuesday: {
        school: { enabled: false },
        fixed_events: [
          null,
          { title: '', start: '10:00', end: '11:00' },
          { title: 'חוג', start: '17:00', end: '18:00' },
        ],
      },
      // wednesday..saturday omitted
    });

    expect(partialSchedule.sunday.pickup.time).toBe('15:45');
    expect(partialSchedule.tuesday.school.enabled).toBe(false);
    expect(partialSchedule.tuesday.fixed_events).toHaveLength(1);
    expect(partialSchedule.tuesday.fixed_events[0]?.title).toBe('חוג');
    expect(partialSchedule.wednesday.school).toEqual({
      enabled: true,
      start: '08:00',
      end: '14:00',
    });

    const fullSnapshot = validateAppSnapshot({
      settings: {
        user_id: DEFAULT_USER_ID,
        morning_peak_start: '08:30',
        morning_peak_end: '13:00',
        afternoon_end: '19:00',
        daily_home_errands_cap_minutes: 30,
        selected_calendar_ids: ['primary'],
        write_calendar_id: null,
        midweek_pickup_time: '15:30',
      },
      activeSprint: null,
      tasks: [],
      templates: [],
      parkingLot: [],
      focusSessions: [],
      activeFocusSession: null,
      externalEvents: [],
    });

    expect(fullSnapshot).not.toBeNull();
    expect(fullSnapshot?.settings.weekly_schedule.tuesday.pickup.time).toBe(
      '15:45',
    );
  });
});
