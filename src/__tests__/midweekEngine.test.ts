import { describe, expect, it } from 'vitest';
import {
  cloneDefaultWeeklySchedule,
  DEFAULT_SETTINGS,
  DEFAULT_USER_ID,
} from '../lib/constants';
import {
  combineDateAndTimeIso,
  getCurrentWeekSundayIso,
  getMidweekDayDateIso,
} from '../lib/dateUtils';
import {
  calculateMidweekSummary,
  detectMidweekDayPlans,
  recommendTasksForPocket,
} from '../lib/midweekEngine';
import type { CalendarEvent, Task, UserSettings, WeeklySchedule } from '../types';

function makeNoSchoolSchedule(
  pickupTime = '15:45',
  fridayPickup = '12:30',
): WeeklySchedule {
  const schedule = cloneDefaultWeeklySchedule();
  for (const key of ['tuesday', 'wednesday', 'thursday', 'friday'] as const) {
    schedule[key].school.enabled = false;
    schedule[key].pickup = {
      enabled: true,
      time: key === 'friday' ? fridayPickup : pickupTime,
    };
    schedule[key].fixed_events = [];
  }
  return schedule;
}

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    weekly_schedule: cloneDefaultWeeklySchedule(),
    midweek_min_pocket_minutes: 20,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? 'task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: 'sprint-1',
    title: overrides.title ?? 'משימת בדיקה',
    hat: 'studio',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'הגדרת סיום לבדיקה',
    first_micro_step: 'צעד ראשון לבדיקה',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'backlog',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-13T08:00:00.000Z',
    updated_at: '2026-12-13T08:00:00.000Z',
    ...overrides,
  };
}

function makeEvent(
  id: string,
  dateIso: string,
  startTime: string,
  endTime: string,
  title = 'פגישה חיצונית',
): CalendarEvent {
  return {
    id,
    title,
    start: combineDateAndTimeIso(dateIso, startTime),
    end: combineDateAndTimeIso(dateIso, endTime),
    source: 'google_external',
    is_locked: true,
  };
}

describe('getCurrentWeekSundayIso & getMidweekDayDateIso', () => {
  it('returns current Sunday for Sun-Fri and advances Saturday to upcoming Sunday for Motzash', () => {
    const sunday = new Date(2026, 11, 13, 10, 0); // Sun Dec 13, 2026
    const monday = new Date(2026, 11, 14, 15, 30);
    const wednesday = new Date(2026, 11, 16, 12, 0);
    const friday = new Date(2026, 11, 18, 9, 0);
    const saturday = new Date(2026, 11, 19, 21, 0);

    expect(getCurrentWeekSundayIso(sunday)).toBe('2026-12-13');
    expect(getCurrentWeekSundayIso(monday)).toBe('2026-12-13');
    expect(getCurrentWeekSundayIso(wednesday)).toBe('2026-12-13');
    expect(getCurrentWeekSundayIso(friday)).toBe('2026-12-13');
    expect(getCurrentWeekSundayIso(saturday)).toBe('2026-12-20');
  });

  it('resolves Tuesday through Friday dates from Sunday week anchor', () => {
    expect(getMidweekDayDateIso('2026-12-13', 'tuesday')).toBe('2026-12-15');
    expect(getMidweekDayDateIso('2026-12-13', 'wednesday')).toBe('2026-12-16');
    expect(getMidweekDayDateIso('2026-12-13', 'thursday')).toBe('2026-12-17');
    expect(getMidweekDayDateIso('2026-12-13', 'friday')).toBe('2026-12-18');
  });
});

describe('detectMidweekDayPlans', () => {
  const weekStart = '2026-12-13';
  const tuesday = '2026-12-15';
  const wednesday = '2026-12-16';
  const thursday = '2026-12-17';
  const friday = '2026-12-18';

  it('subtracts default school hours (08:00-14:00), pickup (15:45), and Tuesday evening studies (16:30-21:30)', () => {
    const plans = detectMidweekDayPlans({
      weekStartDate: weekStart,
      settings: makeSettings(),
      tasks: [],
      externalEvents: [],
    });

    const tuePlan = plans.find((p) => p.day_key === 'tuesday')!;
    const wedPlan = plans.find((p) => p.day_key === 'wednesday')!;
    const friPlan = plans.find((p) => p.day_key === 'friday')!;

    // Tuesday: 08:00-14:00 school, 15:45-16:15 pickup, 16:30-21:30 studies -> only 14:00-15:45 free (105m)
    expect(tuePlan.window_end).toBe('15:45');
    expect(
      tuePlan.free_pockets.map((p) => [p.start_time, p.end_time, p.duration_minutes]),
    ).toEqual([['14:00', '15:45', 105]]);
    expect(tuePlan.total_free_minutes).toBe(105);
    expect(tuePlan.busy_events.map((e) => e.title)).toEqual([
      'בית ספר',
      'איסוף מהגן',
      'לימודים',
    ]);

    // Wednesday & Friday: school 08:00-14:00, pickup 15:45 -> 14:00-15:45 (105m)
    expect(wedPlan.total_free_minutes).toBe(105);
    expect(friPlan.total_free_minutes).toBe(105);
  });

  it('excludes Tuesday evening studies (16:30-21:30) even when pickup is turned off', () => {
    const schedule = cloneDefaultWeeklySchedule();
    schedule.tuesday.pickup.enabled = false;

    const plans = detectMidweekDayPlans({
      weekStartDate: weekStart,
      settings: makeSettings({ weekly_schedule: schedule, afternoon_end: '22:00' }),
      tasks: [],
      externalEvents: [],
    });

    const tuePlan = plans.find((p) => p.day_key === 'tuesday')!;
    // Free only between school end (14:00) and studies start (16:30) -> 150 min;
    // 21:30-22:00 is 30 min after studies
    expect(
      tuePlan.free_pockets.map((p) => [p.start_time, p.end_time, p.duration_minutes]),
    ).toEqual([
      ['14:00', '16:30', 150],
      ['21:30', '22:00', 30],
    ]);
  });

  it('detects daytime free gaps, merges overlapping busy blocks, and ignores short gaps when school is off', () => {
    const events: CalendarEvent[] = [
      // Tuesday: overlapping busy blocks 08:30-10:00 + 09:30-11:00 -> merged 08:30-11:00
      // Gap before 08:30 is 30 min (08:00-08:30 >= 20 min -> kept)
      // Scheduled task 11:15-12:00 leaves a 15 min gap (11:00-11:15 < 20 min -> filtered out)
      // Remaining gap 12:00-15:45 (225 min -> kept)
      makeEvent('ev-1', tuesday, '08:30', '10:00', 'שיעור בוקר'),
      makeEvent('ev-2', tuesday, '09:30', '11:00', 'הכנת סדנה'),
    ];
    const tasks: Task[] = [
      makeTask({
        id: 'scheduled-tue',
        status: 'in_progress',
        scheduled_start: combineDateAndTimeIso(tuesday, '11:15'),
        scheduled_end: combineDateAndTimeIso(tuesday, '12:00'),
        estimated_minutes: 45,
      }),
    ];

    const plans = detectMidweekDayPlans({
      weekStartDate: weekStart,
      settings: makeSettings({ weekly_schedule: makeNoSchoolSchedule('15:45', '12:30') }),
      tasks,
      externalEvents: events,
    });

    const tuePlan = plans.find((p) => p.day_key === 'tuesday')!;
    expect(tuePlan.free_pockets.map((p) => [p.start_time, p.end_time, p.duration_minutes])).toEqual([
      ['08:00', '08:30', 30],
      ['12:00', '15:45', 225],
    ]);
    expect(tuePlan.total_free_minutes).toBe(255);
  });

  it('strictly protects evening hours after pickup time and Friday pickup time', () => {
    const events: CalendarEvent[] = [
      // Wednesday has an evening dinner/class 17:00-19:00 and a late afternoon block 14:30-18:00
      // Pockets must never cross past 15:45!
      makeEvent('ev-wed-evening', wednesday, '17:00', '19:00', 'זמן משפחה'),
      makeEvent('ev-wed-pickup-span', wednesday, '14:30', '18:00', 'פגישה ארוכה'),
      // Thursday completely busy during day 08:00-15:45 -> 0 pockets even if evening is free
      makeEvent('ev-thu-full', thursday, '08:00', '15:45', 'יום מרתון'),
      // Friday busy 08:00-10:30 -> only 10:30-12:30 (120 min) protected by 12:30 Friday pickup
      makeEvent('ev-fri-morning', friday, '08:00', '10:30', 'סדנת בוקר'),
    ];

    const plans = detectMidweekDayPlans({
      weekStartDate: weekStart,
      settings: makeSettings({ weekly_schedule: makeNoSchoolSchedule('15:45', '12:30') }),
      tasks: [],
      externalEvents: events,
    });

    const wedPlan = plans.find((p) => p.day_key === 'wednesday')!;
    const thuPlan = plans.find((p) => p.day_key === 'thursday')!;
    const friPlan = plans.find((p) => p.day_key === 'friday')!;

    expect(wedPlan.window_end).toBe('15:45');
    expect(wedPlan.free_pockets).toHaveLength(1);
    expect(wedPlan.free_pockets[0]?.start_time).toBe('08:00');
    expect(wedPlan.free_pockets[0]?.end_time).toBe('14:30');

    expect(thuPlan.free_pockets).toEqual([]);
    expect(thuPlan.total_free_minutes).toBe(0);

    expect(friPlan.window_end).toBe('12:30');
    expect(friPlan.free_pockets.map((p) => [p.start_time, p.end_time, p.duration_minutes])).toEqual([
      ['10:30', '12:30', 120],
    ]);
  });
});

describe('recommendTasksForPocket', () => {
  const weekStart = '2026-12-13';
  const wednesday = '2026-12-16';

  it('ranks unfinished must_this_week / buffer_next_week exact fits above errands/bonus and excludes already midweek-scheduled tasks', () => {
    const pocket = {
      id: `${wednesday}:10:00`,
      day_key: 'wednesday' as const,
      date_iso: wednesday,
      start_iso: combineDateAndTimeIso(wednesday, '10:00'),
      end_iso: combineDateAndTimeIso(wednesday, '10:50'),
      start_time: '10:00',
      end_time: '10:50',
      duration_minutes: 50,
      period_label: 'בוקר בעבודה' as const,
      quality: 'prime' as const,
    };

    const tasks: Task[] = [
      makeTask({
        id: 'bonus',
        title: 'פרויקט בונוס',
        tier: 'bonus_project',
        hat: 'personal_projects',
        estimated_minutes: 45,
      }),
      makeTask({
        id: 'errand',
        title: 'טלפון קצר',
        tier: 'errand',
        hat: 'home_errands',
        estimated_minutes: 20,
      }),
      makeTask({
        id: 'must-exact',
        title: 'הכנת מערך הוראה',
        tier: 'must_this_week',
        hat: 'teaching',
        estimated_minutes: 45,
      }),
      makeTask({
        id: 'buffer-fit',
        title: 'תכנון גילוף לשבוע הבא',
        tier: 'buffer_next_week',
        hat: 'studio',
        estimated_minutes: 45,
      }),
      makeTask({
        id: 'already-midweek',
        title: 'משימה שכבר שובצה ליום רביעי',
        tier: 'must_this_week',
        hat: 'teaching',
        rollover_count: 2,
        estimated_minutes: 45,
        status: 'in_progress',
        scheduled_start: combineDateAndTimeIso(wednesday, '12:00'),
        scheduled_end: combineDateAndTimeIso(wednesday, '12:45'),
      }),
      makeTask({
        id: 'already-done',
        title: 'משימה שהושלמה',
        tier: 'must_this_week',
        status: 'done',
        estimated_minutes: 30,
      }),
    ];

    const recommendations = recommendTasksForPocket({
      pocket,
      tasks,
      weekStartDate: weekStart,
      limit: 4,
    });

    expect(recommendations.map((r) => r.task.id)).toEqual([
      'must-exact',
      'buffer-fit',
      'errand',
      'bonus',
    ]);
    expect(recommendations[0]?.is_partial_chunk).toBe(false);
    expect(recommendations[0]?.recommended_minutes).toBe(45);
  });

  it('offers partial chunks for larger tasks in 25+ minute pockets and skips oversized tasks in <25 min pockets', () => {
    const bigTask = makeTask({
      id: 'big-studio',
      title: 'עיבוד סדרת דגמים',
      tier: 'must_this_week',
      hat: 'studio',
      estimated_minutes: 90,
    });

    const mediumPocket = {
      id: `${wednesday}:11:00`,
      day_key: 'wednesday' as const,
      date_iso: wednesday,
      start_iso: combineDateAndTimeIso(wednesday, '11:00'),
      end_iso: combineDateAndTimeIso(wednesday, '11:30'),
      start_time: '11:00',
      end_time: '11:30',
      duration_minutes: 30,
      period_label: 'אמצע היום' as const,
      quality: 'quick' as const,
    };

    const tinyPocket = {
      ...mediumPocket,
      id: `${wednesday}:11:00`,
      end_iso: combineDateAndTimeIso(wednesday, '11:20'),
      end_time: '11:20',
      duration_minutes: 20,
    };

    const partialRes = recommendTasksForPocket({
      pocket: mediumPocket,
      tasks: [bigTask],
      weekStartDate: weekStart,
    });
    expect(partialRes).toHaveLength(1);
    expect(partialRes[0]?.is_partial_chunk).toBe(true);
    expect(partialRes[0]?.recommended_minutes).toBe(30);

    const tinyRes = recommendTasksForPocket({
      pocket: tinyPocket,
      tasks: [bigTask],
      weekStartDate: weekStart,
    });
    expect(tinyRes).toEqual([]);
  });
});

describe('calculateMidweekSummary', () => {
  it('computes accurate weekly totals across midweek day plans and backlog progress', () => {
    const weekStart = '2026-12-13';
    const tuesday = '2026-12-15';
    const thursday = '2026-12-17';

    const tasks: Task[] = [
      makeTask({
        id: 't-sched-tue',
        tier: 'must_this_week',
        status: 'in_progress',
        estimated_minutes: 45,
        scheduled_start: combineDateAndTimeIso(tuesday, '14:00'),
        scheduled_end: combineDateAndTimeIso(tuesday, '14:45'),
      }),
      makeTask({
        id: 't-sched-thu',
        tier: 'buffer_next_week',
        status: 'in_progress',
        estimated_minutes: 30,
        scheduled_start: combineDateAndTimeIso(thursday, '14:30'),
        scheduled_end: combineDateAndTimeIso(thursday, '15:00'),
      }),
      makeTask({
        id: 't-open-must',
        tier: 'must_this_week',
        status: 'backlog',
        estimated_minutes: 30,
      }),
      makeTask({
        id: 't-done-buffer',
        tier: 'buffer_next_week',
        status: 'done',
        estimated_minutes: 40,
      }),
    ];

    const plans = detectMidweekDayPlans({
      weekStartDate: weekStart,
      settings: makeSettings(),
      tasks,
      externalEvents: [],
    });

    const summary = calculateMidweekSummary(plans, tasks);

    // With default school 08:00-14:00 and pickup 15:45 (105m/day):
    // Tue: 105 - 45 = 60 (14:45-15:45, 1 pocket)
    // Wed: 105 (14:00-15:45, 1 pocket)
    // Thu: 105 - 30 = 75 (14:00-14:30 [30m] + 15:00-15:45 [45m], 2 pockets)
    // Fri: 105 (14:00-15:45, 1 pocket)
    // Total free = 345, pockets = 5
    expect(summary.total_free_minutes).toBe(345);
    expect(summary.pockets_count).toBe(5);
    expect(summary.scheduled_tasks_count).toBe(2);
    expect(summary.scheduled_minutes).toBe(75);
    // Scheduled (not done) + backlog in must/buffer = 3 open tasks
    expect(summary.open_next_week_tasks_count).toBe(3);
    expect(summary.completed_buffer_count).toBe(1);
  });
});
