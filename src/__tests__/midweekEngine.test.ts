import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, DEFAULT_USER_ID } from '../lib/constants';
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
import type { CalendarEvent, Task, UserSettings } from '../types';

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    ...DEFAULT_SETTINGS,
    midweek_work_start: '08:00',
    midweek_pickup_time: '15:30',
    midweek_friday_end: '12:30',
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

  it('detects daytime free gaps, merges overlapping busy blocks, and ignores short gaps', () => {
    const events: CalendarEvent[] = [
      // Tuesday: overlapping busy blocks 08:30-10:00 + 09:30-11:00 -> merged 08:30-11:00
      // Gap before 08:30 is 30 min (08:00-08:30 >= 20 min -> kept)
      // Scheduled task 11:15-12:00 leaves a 15 min gap (11:00-11:15 < 20 min -> filtered out)
      // Remaining gap 12:00-15:30 (210 min -> kept)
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
      settings: makeSettings(),
      tasks,
      externalEvents: events,
    });

    const tuePlan = plans.find((p) => p.day_key === 'tuesday')!;
    expect(tuePlan.free_pockets.map((p) => [p.start_time, p.end_time, p.duration_minutes])).toEqual([
      ['08:00', '08:30', 30],
      ['12:00', '15:30', 210],
    ]);
    expect(tuePlan.total_free_minutes).toBe(240);
  });

  it('strictly protects evening hours after pickup time and Friday closing time', () => {
    const events: CalendarEvent[] = [
      // Wednesday has an evening dinner/class 17:00-19:00 and a late afternoon block 14:30-18:00
      // Pockets must never cross past 15:30!
      makeEvent('ev-wed-evening', wednesday, '17:00', '19:00', 'זמן משפחה'),
      makeEvent('ev-wed-pickup-span', wednesday, '14:30', '18:00', 'פגישה ארוכה'),
      // Thursday completely busy during day 08:00-15:30 -> 0 pockets even if evening is free
      makeEvent('ev-thu-full', thursday, '08:00', '15:30', 'יום מרתון'),
      // Friday busy 08:00-10:30 -> only 10:30-12:30 (120 min) protected by 12:30 Friday cutoff
      makeEvent('ev-fri-morning', friday, '08:00', '10:30', 'סדנת בוקר'),
    ];

    const plans = detectMidweekDayPlans({
      weekStartDate: weekStart,
      settings: makeSettings(),
      tasks: [],
      externalEvents: events,
    });

    const wedPlan = plans.find((p) => p.day_key === 'wednesday')!;
    const thuPlan = plans.find((p) => p.day_key === 'thursday')!;
    const friPlan = plans.find((p) => p.day_key === 'friday')!;

    expect(wedPlan.window_end).toBe('15:30');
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
        scheduled_start: combineDateAndTimeIso(tuesday, '09:00'),
        scheduled_end: combineDateAndTimeIso(tuesday, '09:45'),
      }),
      makeTask({
        id: 't-sched-thu',
        tier: 'buffer_next_week',
        status: 'in_progress',
        estimated_minutes: 30,
        scheduled_start: combineDateAndTimeIso(thursday, '10:00'),
        scheduled_end: combineDateAndTimeIso(thursday, '10:30'),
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

    // Tue: 450 - 45 = 405; Wed: 450; Thu: 450 - 30 = 420; Fri: 270 -> Total free = 1545
    expect(summary.total_free_minutes).toBe(1545);
    // Tue has 2 pockets (08:00-09:00, 09:45-15:30), Wed has 1, Thu has 2, Fri has 1 -> 6
    expect(summary.pockets_count).toBe(6);
    expect(summary.scheduled_tasks_count).toBe(2);
    expect(summary.scheduled_minutes).toBe(75);
    // Scheduled (not done) + backlog in must/buffer = 3 open tasks
    expect(summary.open_next_week_tasks_count).toBe(3);
    expect(summary.completed_buffer_count).toBe(1);
  });
});
