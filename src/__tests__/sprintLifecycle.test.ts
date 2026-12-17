import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_ID } from '../lib/constants';
import {
  buildMondayWrapUpSummary,
  closeSprintAndRollover,
  instantiateTasksFromTemplates,
  splitTaskIntoTwo,
} from '../lib/sprintLifecycle';
import type {
  FocusSession,
  RecurringTemplate,
  Task,
  WeeklySprint,
} from '../types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: 'sprint-1',
    title: 'הכנת מערך שיעור',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מצגת ודף עבודה',
    first_micro_step: 'פתיחת תבנית',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: '2026-12-20T08:30:00',
    scheduled_end: '2026-12-20T09:15:00',
    google_event_id: 'gev-1',
    created_at: '2026-12-19T18:00:00Z',
    updated_at: '2026-12-19T18:00:00Z',
    ...overrides,
  };
}

function makeSprint(overrides: Partial<WeeklySprint> = {}): WeeklySprint {
  return {
    id: 'sprint-1',
    user_id: DEFAULT_USER_ID,
    week_start_date: '2026-12-20',
    status: 'active',
    has_active_studio_project: false,
    anchor_task_id: 'task-1',
    motzash_completed_at: '2026-12-19T19:00:00Z',
    completed_at: null,
    ...overrides,
  };
}

describe('sprintLifecycle', () => {
  it('builds Monday wrap-up summary with variance, focus breaks, and repeated rollover tasks', () => {
    const sprint = makeSprint();
    const tasks: Task[] = [
      makeTask({
        id: 't-done',
        status: 'done',
        estimated_minutes: 45,
        actual_minutes: 55,
      }),
      makeTask({
        id: 't-stuck',
        status: 'planned',
        estimated_minutes: 60,
        actual_minutes: 20,
        rollover_count: 1,
      }),
      makeTask({
        id: 't-first-miss',
        status: 'planned',
        estimated_minutes: 30,
        actual_minutes: 0,
        rollover_count: 0,
      }),
    ];
    const sessions: FocusSession[] = [
      {
        id: 's1',
        task_id: 't-done',
        started_at: '2026-12-20T08:30:00Z',
        ended_at: '2026-12-20T09:25:00Z',
        planned_minutes: 45,
        actual_minutes: 55,
        extensions_used: 1,
        focus_breaks_count: 2,
        outcome: 'completed',
      },
      {
        id: 's2',
        task_id: 't-stuck',
        started_at: '2026-12-20T10:00:00Z',
        ended_at: '2026-12-20T10:20:00Z',
        planned_minutes: 60,
        actual_minutes: 20,
        extensions_used: 0,
        focus_breaks_count: 1,
        outcome: 'paused',
      },
    ];

    const summary = buildMondayWrapUpSummary(sprint, tasks, sessions);
    expect(summary.completed_tasks.map((t) => t.id)).toEqual(['t-done']);
    expect(summary.unfinished_tasks.map((t) => t.id)).toEqual([
      't-stuck',
      't-first-miss',
    ]);
    expect(summary.planned_minutes_total).toBe(135);
    expect(summary.actual_minutes_total).toBe(75);
    expect(summary.variance_minutes).toBe(-60);
    expect(summary.total_focus_breaks).toBe(3);
    expect(summary.repeated_rollover_tasks.map((t) => t.id)).toEqual(['t-stuck']);
  });

  it('closes sprint, moves unfinished tasks to backlog with rollover_count + 1, and flags >= 2', () => {
    const sprint = makeSprint();
    const tasks: Task[] = [
      makeTask({ id: 't-done', status: 'done', rollover_count: 0 }),
      makeTask({ id: 't-miss-1', status: 'planned', rollover_count: 0 }),
      makeTask({ id: 't-miss-2', status: 'in_progress', rollover_count: 1 }),
      makeTask({
        id: 't-backlog',
        sprint_id: null,
        status: 'backlog',
        rollover_count: 0,
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
      }),
    ];

    const nowIso = '2026-12-21T20:00:00Z';
    const result = closeSprintAndRollover(sprint, tasks, nowIso);

    expect(result.closedSprint.status).toBe('completed');
    expect(result.closedSprint.completed_at).toBe(nowIso);
    expect(result.rolledOverCount).toBe(2);
    expect(result.flaggedForSplitIds).toEqual(['t-miss-2']);

    const miss2 = result.updatedTasks.find((t) => t.id === 't-miss-2');
    expect(miss2?.status).toBe('backlog');
    expect(miss2?.sprint_id).toBeNull();
    expect(miss2?.rollover_count).toBe(2);
    expect(miss2?.scheduled_start).toBeNull();
    expect(miss2?.google_event_id).toBeNull();

    const doneTask = result.updatedTasks.find((t) => t.id === 't-done');
    expect(doneTask?.status).toBe('done');
    expect(doneTask?.sprint_id).toBe('sprint-1');
    expect(doneTask?.rolled_from_sprint_id).toBeUndefined();
    expect(doneTask?.rolled_scheduled_start).toBeUndefined();
    expect(doneTask?.rolled_scheduled_end).toBeUndefined();
  });

  it('records rolled_from_sprint_id and original schedule on unfinished tasks while leaving done and backlog tasks untouched', () => {
    const sprint = makeSprint({ id: 'sprint-close-1' });
    const tasks: Task[] = [
      makeTask({
        id: 't-done',
        sprint_id: 'sprint-close-1',
        status: 'done',
        scheduled_start: '2026-12-20T08:30:00',
        scheduled_end: '2026-12-20T09:15:00',
      }),
      makeTask({
        id: 't-unfinished-scheduled',
        sprint_id: 'sprint-close-1',
        status: 'planned',
        scheduled_start: '2026-12-21T10:00:00',
        scheduled_end: '2026-12-21T11:30:00',
      }),
      makeTask({
        id: 't-unfinished-unscheduled',
        sprint_id: 'sprint-close-1',
        status: 'in_progress',
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
      }),
      makeTask({
        id: 't-already-backlog',
        sprint_id: null,
        status: 'backlog',
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
      }),
    ];

    const nowIso = '2026-12-21T20:30:00Z';
    const result = closeSprintAndRollover(sprint, tasks, nowIso);

    const rolledScheduled = result.updatedTasks.find(
      (t) => t.id === 't-unfinished-scheduled',
    );
    expect(rolledScheduled).toMatchObject({
      sprint_id: null,
      status: 'backlog',
      scheduled_start: null,
      scheduled_end: null,
      google_event_id: null,
      rolled_from_sprint_id: 'sprint-close-1',
      rolled_scheduled_start: '2026-12-21T10:00:00',
      rolled_scheduled_end: '2026-12-21T11:30:00',
    });

    const rolledUnscheduled = result.updatedTasks.find(
      (t) => t.id === 't-unfinished-unscheduled',
    );
    expect(rolledUnscheduled).toMatchObject({
      sprint_id: null,
      status: 'backlog',
      scheduled_start: null,
      scheduled_end: null,
      rolled_from_sprint_id: 'sprint-close-1',
      rolled_scheduled_start: null,
      rolled_scheduled_end: null,
    });

    const doneTask = result.updatedTasks.find((t) => t.id === 't-done');
    expect(doneTask).toEqual(tasks[0]);

    const backlogTask = result.updatedTasks.find(
      (t) => t.id === 't-already-backlog',
    );
    expect(backlogTask).toEqual(tasks[3]);
  });

  it('splits a stuck rollover task into two smaller clean backlog tasks', () => {
    const stuck = makeTask({
      id: 'stuck-1',
      title: 'סידור ארכיון אולפן',
      estimated_minutes: 45,
      rollover_count: 2,
    });
    let seq = 0;
    const [part1, part2] = splitTaskIntoTwo(
      stuck,
      '2026-12-21T20:05:00Z',
      () => `split-${++seq}`,
    );

    expect(part1.id).toBe('split-1');
    expect(part2.id).toBe('split-2');
    expect(part1.title).toContain('חלק א');
    expect(part2.title).toContain('חלק ב');
    expect(part1.rollover_count).toBe(0);
    expect(part2.rollover_count).toBe(0);
    expect(part1.status).toBe('backlog');
    expect(part1.estimated_minutes + part2.estimated_minutes).toBe(45);
  });

  it('instantiates sprint tasks from recurring templates without duplicates', () => {
    const templates: RecurringTemplate[] = [
      {
        id: 'tpl-1',
        user_id: DEFAULT_USER_ID,
        title: 'מערך שיעור שבועי',
        hat: 'teaching',
        tier: 'must_this_week',
        default_estimated_minutes: 45,
      },
      {
        id: 'tpl-2',
        user_id: DEFAULT_USER_ID,
        title: 'טיפול בכביסה ודואר',
        hat: 'home_errands',
        tier: 'errand',
        default_estimated_minutes: 25,
      },
    ];
    const existingTasks: Task[] = [
      makeTask({
        id: 'already',
        sprint_id: 'sprint-1',
        title: 'מערך שיעור שבועי',
        hat: 'teaching',
      }),
    ];

    let seq = 0;
    const created = instantiateTasksFromTemplates(
      templates,
      existingTasks,
      'sprint-1',
      DEFAULT_USER_ID,
      '2026-12-19T19:00:00Z',
      () => `gen-${++seq}`,
    );

    expect(created).toHaveLength(1);
    expect(created[0]?.title).toBe('טיפול בכביסה ודואר');
    expect(created[0]?.energy_slot).toBe('afternoon_light');
    expect(created[0]?.status).toBe('planned');
  });
});
