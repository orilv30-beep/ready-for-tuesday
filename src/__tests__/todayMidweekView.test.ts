import { describe, expect, it } from 'vitest';
import { cloneDefaultWeeklySchedule, DEFAULT_SETTINGS } from '../lib/constants';
import { getSchoolPlanKey, getSchoolTaskBlocksForDate } from '../lib/schoolTimeEngine';
import { buildTodayMidweekViewModel } from '../lib/todayMidweekView';
import type { CalendarEvent, Task, UserSettings } from '../types';

function makeSettings(): UserSettings {
  const schedule = cloneDefaultWeeklySchedule();
  // Tuesday 2026-12-22: school 08:00-13:00, pickup 15:45, plus a school stay block 10:00-11:00
  schedule.tuesday = {
    school: { enabled: true, start: '08:00', end: '13:00' },
    pickup: { enabled: true, time: '15:45' },
    fixed_events: [
      {
        id: 'stay-tue-1',
        title: 'שעת שהייה',
        start: '10:00',
        end: '11:00',
        is_school_task_time: true,
      },
    ],
  };
  return {
    ...DEFAULT_SETTINGS,
    weekly_schedule: schedule,
  };
}

function makeTask(overrides: Partial<Task> & { id: string }): Task {
  return {
    user_id: 'u1',
    sprint_id: null,
    title: 'משימה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן',
    first_micro_step: 'להתחיל',
    estimated_minutes: 30,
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

describe('buildTodayMidweekViewModel', () => {
  it('returns isMidweek=false on Sunday and Monday', () => {
    const sunday = new Date(2026, 11, 20, 10, 0); // Sunday 2026-12-20
    const monday = new Date(2026, 11, 21, 10, 0); // Monday 2026-12-21

    const sunModel = buildTodayMidweekViewModel({
      now: sunday,
      settings: makeSettings(),
      tasks: [],
      externalEvents: [],
      schoolPlans: {},
    });
    const monModel = buildTodayMidweekViewModel({
      now: monday,
      settings: makeSettings(),
      tasks: [],
      externalEvents: [],
      schoolPlans: {},
    });

    expect(sunModel.isMidweek).toBe(false);
    expect(sunModel.timelineItems).toEqual([]);
    expect(monModel.isMidweek).toBe(false);
    expect(monModel.timelineItems).toEqual([]);
  });

  it('combines school blocks with planned tasks, today scheduled tasks, and free pockets chronologically on Tuesday', () => {
    const tuesday = new Date(2026, 11, 22, 9, 0); // Tuesday 2026-12-22
    const settings = makeSettings();

    const schoolTask = makeTask({
      id: 'task-school',
      title: 'בדיקת מבחנים',
      estimated_minutes: 25,
    });
    const pocketTask = makeTask({
      id: 'task-pocket',
      title: 'עדכון לקוחות אולפן',
      hat: 'studio',
      scheduled_start: '2026-12-22T13:30:00',
      scheduled_end: '2026-12-22T14:00:00',
      estimated_minutes: 30,
    });
    const otherDayTask = makeTask({
      id: 'task-wed',
      title: 'משימה לרביעי',
      scheduled_start: '2026-12-23T13:30:00',
      scheduled_end: '2026-12-23T14:00:00',
    });
    const doneTodayTask = makeTask({
      id: 'task-done',
      title: 'הושלם',
      status: 'done',
      scheduled_start: '2026-12-22T14:00:00',
      scheduled_end: '2026-12-22T14:30:00',
    });

    const schoolBlock = getSchoolTaskBlocksForDate('2026-12-22', settings, [])[0]!;
    const planKey = getSchoolPlanKey('2026-12-22', schoolBlock.id);

    const model = buildTodayMidweekViewModel({
      now: tuesday,
      settings,
      tasks: [schoolTask, pocketTask, otherDayTask, doneTodayTask],
      externalEvents: [],
      schoolPlans: {
        [planKey]: ['task-school'],
      },
    });

    expect(model.isMidweek).toBe(true);
    expect(model.dateIso).toBe('2026-12-22');
    expect(model.dayLabel).toBe('יום שלישי');
    expect(model.hasAnyContent).toBe(true);

    // School window with its planned task
    expect(model.schoolWindows).toHaveLength(1);
    expect(model.schoolWindows[0]!.tasks.map((t) => t.id)).toEqual(['task-school']);

    // Only open scheduled tasks for Tuesday (excludes Wednesday & done)
    expect(model.scheduledWindows.map((w) => w.task.id)).toEqual(['task-pocket']);

    // Free pockets around 13:00-13:30 and 14:00-15:45
    expect(model.freePockets.length).toBeGreaterThanOrEqual(2);
    expect(model.openTasksCount).toBe(2);

    // Chronological order: 10:00 school -> 13:00 pocket -> 13:30 scheduled -> 14:00 pocket
    const kinds = model.timelineItems.map((item) => item.kind);
    expect(kinds[0]).toBe('school');
    expect(kinds).toContain('scheduled_task');
    expect(kinds).toContain('free_pocket');
  });

  it('returns hasAnyContent=false when Tuesday is completely blocked with no school blocks or tasks', () => {
    const tuesday = new Date(2026, 11, 22, 9, 0);
    const schedule = cloneDefaultWeeklySchedule();
    schedule.tuesday = {
      school: { enabled: true, start: '08:00', end: '15:45' },
      pickup: { enabled: true, time: '15:45' },
      fixed_events: [],
    };
    const settings: UserSettings = {
      ...DEFAULT_SETTINGS,
      weekly_schedule: schedule,
    };
    const externalEvents: CalendarEvent[] = [];

    const model = buildTodayMidweekViewModel({
      now: tuesday,
      settings,
      tasks: [],
      externalEvents,
      schoolPlans: {},
    });

    expect(model.isMidweek).toBe(true);
    expect(model.hasAnyContent).toBe(false);
    expect(model.timelineItems).toEqual([]);
  });
});
