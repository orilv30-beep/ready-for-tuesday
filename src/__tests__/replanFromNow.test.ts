import { describe, expect, it } from 'vitest';
import { cloneDefaultWeeklySchedule, DEFAULT_SETTINGS } from '../lib/constants';
import {
  buildReplanFromNow,
  getLockedReplanTaskIds,
  type ReplanSnapshotSlice,
} from '../lib/replanFromNow';
import { getSchoolPlanKey, getSchoolTaskBlocksForDate } from '../lib/schoolTimeEngine';
import type { Task, UserSettings, WeeklySprint } from '../types';

const WEEK_START = '2026-12-20'; // Sunday

function makeSettings(): UserSettings {
  const schedule = cloneDefaultWeeklySchedule();
  schedule.sunday = {
    school: { enabled: false, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  };
  schedule.monday = {
    school: { enabled: false, start: '08:00', end: '14:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  };
  schedule.tuesday = {
    school: { enabled: true, start: '08:00', end: '13:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [
      {
        id: 'stay-tue',
        title: 'שעת שהייה',
        start: '11:00',
        end: '12:00',
        is_school_task_time: true,
      },
    ],
  };
  schedule.wednesday = {
    school: { enabled: true, start: '08:00', end: '13:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [],
  };
  return {
    ...DEFAULT_SETTINGS,
    weekly_schedule: schedule,
  };
}

function makeSprint(overrides?: Partial<WeeklySprint>): WeeklySprint {
  return {
    id: 'sprint-1',
    user_id: 'u1',
    week_start_date: WEEK_START,
    status: 'active',
    has_active_studio_project: false,
    anchor_task_id: null,
    motzash_completed_at: '2026-12-19T19:00:00Z',
    completed_at: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> & { id: string }): Task {
  return {
    user_id: 'u1',
    sprint_id: 'sprint-1',
    title: 'משימה',
    hat: 'studio',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן',
    first_micro_step: 'להתחיל',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-20T08:00:00Z',
    updated_at: '2026-12-20T08:00:00Z',
    ...overrides,
  };
}

describe('replanFromNow', () => {
  it('locks done, in_progress, active focus, anchor, and already-started/past blocks', () => {
    const now = new Date(2026, 11, 20, 10, 30); // Sunday 10:30
    const sprint = makeSprint({ anchor_task_id: 't-anchor' });

    const tasks: Task[] = [
      makeTask({ id: 't-done', status: 'done' }),
      makeTask({ id: 't-in-progress', status: 'in_progress' }),
      makeTask({ id: 't-focus', status: 'planned' }),
      makeTask({
        id: 't-anchor',
        title: 'מיקס עוגן',
        scheduled_start: '2026-12-20T11:30:00',
        scheduled_end: '2026-12-20T12:15:00',
      }),
      makeTask({
        id: 't-past-block',
        title: 'משימה שכבר התחילה',
        scheduled_start: '2026-12-20T09:00:00',
        scheduled_end: '2026-12-20T09:45:00',
      }),
      makeTask({
        id: 't-open-future',
        title: 'הקלטת גיטרה באולפן',
        scheduled_start: '2026-12-20T14:00:00',
        scheduled_end: '2026-12-20T14:45:00',
      }),
      makeTask({
        id: 't-open-unscheduled',
        title: 'מאסטרינג שיר באולפן',
        scheduled_start: null,
        scheduled_end: null,
      }),
    ];

    const snapshot: ReplanSnapshotSlice = {
      settings: makeSettings(),
      activeSprint: sprint,
      tasks,
      externalEvents: [],
      activeFocusSession: {
        id: 'fs-1',
        task_id: 't-focus',
        started_at: '2026-12-20T10:15:00',
        ended_at: null,
        planned_minutes: 30,
        actual_minutes: 0,
        extensions_used: 0,
        focus_breaks_count: 0,
        outcome: null,
      },
      schoolPlans: {},
    };

    const locked = getLockedReplanTaskIds(snapshot, now);
    expect(locked.has('t-done')).toBe(true);
    expect(locked.has('t-in-progress')).toBe(true);
    expect(locked.has('t-focus')).toBe(true);
    expect(locked.has('t-anchor')).toBe(true);
    expect(locked.has('t-past-block')).toBe(true);
    expect(locked.has('t-open-future')).toBe(false);
    expect(locked.has('t-open-unscheduled')).toBe(false);

    const result = buildReplanFromNow({ snapshot, now });
    expect(result.nowTimeLabel).toBe('10:30');
    expect(result.eligibleTaskIds).toEqual(['t-open-future', 't-open-unscheduled']);

    // None of the locked tasks appear in payload
    const touchedIds = new Set(result.movedTaskIds);
    expect(touchedIds.has('t-done')).toBe(false);
    expect(touchedIds.has('t-in-progress')).toBe(false);
    expect(touchedIds.has('t-focus')).toBe(false);
    expect(touchedIds.has('t-anchor')).toBe(false);
    expect(touchedIds.has('t-past-block')).toBe(false);

    // Every new placement starts at or after now (10:30)
    for (const p of result.payload.sprintPlacements) {
      expect(new Date(p.startIso).getTime()).toBeGreaterThanOrEqual(now.getTime());
    }
    for (const p of result.payload.midweekPocketPlacements) {
      expect(new Date(p.startIso).getTime()).toBeGreaterThanOrEqual(now.getTime());
    }
    expect(result.movedCount).toBeGreaterThan(0);
  });

  it('never places any slot before now even late on Monday evening or midweek', () => {
    const lateMonday = new Date(2026, 11, 21, 22, 0); // Monday 22:00
    const homeOnlyTask = makeTask({
      id: 't-home',
      title: 'מיקס באולפן בבית',
      hat: 'studio',
      location: 'home',
      estimated_minutes: 60,
    });

    const snapshot: ReplanSnapshotSlice = {
      settings: makeSettings(),
      activeSprint: makeSprint(),
      tasks: [homeOnlyTask],
      externalEvents: [],
      activeFocusSession: null,
      schoolPlans: {},
    };

    const result = buildReplanFromNow({ snapshot, now: lateMonday });
    // Should NOT fall back to Sunday 08:30!
    expect(result.payload.sprintPlacements).toEqual([]);
    for (const p of result.payload.midweekPocketPlacements) {
      expect(new Date(p.startIso).getTime()).toBeGreaterThanOrEqual(
        lateMonday.getTime(),
      );
    }
  });

  it('replans midweek tasks into remaining future windows starting from now (never past days)', () => {
    const tuesdayAfternoon = new Date(2026, 11, 22, 13, 15); // Tuesday 13:15
    const settings = makeSettings();
    const tueBlock = getSchoolTaskBlocksForDate('2026-12-22', settings, [])[0]!;
    const pastSchoolKey = getSchoolPlanKey('2026-12-22', tueBlock.id);
    const pastSchoolTask = makeTask({
      id: 't-past-school',
      sprint_id: null,
      title: 'משימת שהייה שעברה',
      hat: 'teaching',
    });
    const futureMidweekTask = makeTask({
      id: 't-future-midweek',
      sprint_id: null,
      title: 'משימת כיס רביעי',
      hat: 'teaching',
      estimated_minutes: 30,
      scheduled_start: '2026-12-23T14:30:00',
      scheduled_end: '2026-12-23T15:00:00',
    });

    const snapshot: ReplanSnapshotSlice = {
      settings,
      activeSprint: null,
      tasks: [pastSchoolTask, futureMidweekTask],
      externalEvents: [],
      activeFocusSession: null,
      schoolPlans: {
        [pastSchoolKey]: ['t-past-school'],
      },
    };

    const result = buildReplanFromNow({ snapshot, now: tuesdayAfternoon });
    expect(result.lockedTaskIds.has('t-past-school')).toBe(true);
    expect(result.eligibleTaskIds).toEqual(['t-future-midweek']);
    expect(result.payload.sprintPlacements).toEqual([]);
    expect(result.payload.midweekPocketPlacements).toHaveLength(1);
    const placed = result.payload.midweekPocketPlacements[0]!;
    expect(new Date(placed.startIso).getTime()).toBeGreaterThanOrEqual(
      tuesdayAfternoon.getTime(),
    );
  });

  it('returns an empty output when there is nothing to replan', () => {
    const now = new Date(2026, 11, 20, 10, 0);
    const snapshot: ReplanSnapshotSlice = {
      settings: makeSettings(),
      activeSprint: makeSprint(),
      tasks: [
        makeTask({ id: 't-done', status: 'done' }),
        makeTask({
          id: 't-unrelated-backlog',
          sprint_id: null,
          status: 'backlog',
        }),
      ],
      externalEvents: [],
      activeFocusSession: null,
      schoolPlans: {},
    };

    const result = buildReplanFromNow({ snapshot, now });
    expect(result.eligibleTaskIds).toEqual([]);
    expect(result.movedCount).toBe(0);
    expect(result.payload).toEqual({
      sprintPlacements: [],
      midweekPocketPlacements: [],
      midweekSchoolPlacements: [],
    });
  });
});
