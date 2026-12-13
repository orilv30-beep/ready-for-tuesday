import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_ID } from '../lib/constants';
import {
  calculateSprintProgress,
  canScheduleTaskInSlot,
  canUseFocusExtension,
  getUpNextMorningTasks,
  isRolloverSplitRecommended,
  selectActiveTask,
  validateErrandsCap,
} from '../lib/gatekeeperEngine';
import type { FocusSession, Task, WeeklySprint } from '../types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: DEFAULT_USER_ID,
    sprint_id: 'sprint-1',
    title: 'משימה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'גמור',
    first_micro_step: 'פתיחה',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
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
    anchor_task_id: null,
    motzash_completed_at: '2026-12-19T19:00:00Z',
    completed_at: null,
    ...overrides,
  };
}

describe('gatekeeperEngine', () => {
  it('unlocks obligation gate strictly when 100% of must_this_week tasks are done', () => {
    const partialTasks: Task[] = [
      makeTask({ id: 'm1', tier: 'must_this_week', status: 'done' }),
      makeTask({ id: 'm2', tier: 'must_this_week', status: 'planned' }),
      makeTask({ id: 'b1', tier: 'buffer_next_week', status: 'done' }),
    ];

    const partial = calculateSprintProgress(partialTasks, 'sprint-1');
    expect(partial.must_done).toBe(1);
    expect(partial.must_total).toBe(2);
    expect(partial.must_percent).toBe(50);
    expect(partial.buffer_percent).toBe(100);
    expect(partial.obligation_gate_unlocked).toBe(false);

    const completeTasks: Task[] = [
      makeTask({ id: 'm1', tier: 'must_this_week', status: 'done' }),
      makeTask({ id: 'm2', tier: 'must_this_week', status: 'done' }),
    ];
    const unlocked = calculateSprintProgress(completeTasks, 'sprint-1');
    expect(unlocked.must_percent).toBe(100);
    expect(unlocked.obligation_gate_unlocked).toBe(true);

    const emptyMust = calculateSprintProgress(
      [makeTask({ id: 'b1', tier: 'buffer_next_week', status: 'done' })],
      'sprint-1',
    );
    expect(emptyMust.obligation_gate_unlocked).toBe(false);
  });

  it('selects active task prioritizing in_progress, then anchor, then morning priority', () => {
    const sprint = makeSprint({ anchor_task_id: 'anchor-1' });
    const tasks: Task[] = [
      makeTask({ id: 'other-1', hat: 'teaching', status: 'planned' }),
      makeTask({ id: 'anchor-1', hat: 'studio', status: 'planned' }),
    ];
    expect(selectActiveTask(tasks, sprint)?.id).toBe('anchor-1');

    const withInProgress: Task[] = [
      makeTask({ id: 'other-1', hat: 'teaching', status: 'in_progress' }),
      makeTask({ id: 'anchor-1', hat: 'studio', status: 'planned' }),
    ];
    expect(selectActiveTask(withInProgress, sprint)?.id).toBe('other-1');

    const afterAnchorDone: Task[] = [
      makeTask({ id: 'anchor-1', hat: 'teaching', status: 'done' }),
      makeTask({
        id: 'buf-1',
        hat: 'teaching',
        tier: 'buffer_next_week',
        status: 'planned',
      }),
      makeTask({
        id: 'must-2',
        hat: 'studio',
        tier: 'must_this_week',
        status: 'planned',
      }),
    ];
    expect(selectActiveTask(afterAnchorDone, sprint)?.id).toBe('must-2');
  });

  it('lists up-next morning tasks excluding active task and errands', () => {
    const sprint = makeSprint();
    const tasks: Task[] = [
      makeTask({ id: 'active', status: 'in_progress' }),
      makeTask({ id: 'errand', hat: 'home_errands', tier: 'errand', energy_slot: 'afternoon_light' }),
      makeTask({ id: 'buf', tier: 'buffer_next_week', energy_slot: 'morning_peak' }),
      makeTask({ id: 'must-b', hat: 'studio', tier: 'must_this_week', energy_slot: 'morning_peak' }),
      makeTask({ id: 'must-a', hat: 'teaching', tier: 'must_this_week', energy_slot: 'morning_peak' }),
    ];

    const upNext = getUpNextMorningTasks(tasks, sprint, 'active', 2);
    expect(upNext.map((t) => t.id)).toEqual(['must-a', 'must-b']);

    const studioPrioritySprint = makeSprint({ has_active_studio_project: true });
    const studioEarlierTasks: Task[] = [
      makeTask({
        id: 'studio-early',
        hat: 'studio',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        created_at: '2026-12-19T17:00:00Z',
      }),
      makeTask({
        id: 'teach-later',
        hat: 'teaching',
        tier: 'must_this_week',
        energy_slot: 'morning_peak',
        created_at: '2026-12-19T18:00:00Z',
      }),
    ];
    expect(
      getUpNextMorningTasks(studioEarlierTasks, studioPrioritySprint, null, 2).map(
        (t) => t.id,
      ),
    ).toEqual(['studio-early', 'teach-later']);
  });

  it('blocks home errands from morning_peak and enforces 30-min errands cap', () => {
    const blocked = canScheduleTaskInSlot(
      { hat: 'home_errands', tier: 'errand' },
      'morning_peak',
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBeTruthy();

    const allowedAfternoon = canScheduleTaskInSlot(
      { hat: 'home_errands', tier: 'errand' },
      'afternoon_light',
    );
    expect(allowedAfternoon.allowed).toBe(true);

    const capOk = validateErrandsCap(15, 15, 30);
    expect(capOk).toEqual({ withinCap: true, totalMinutes: 30, excessMinutes: 0 });

    const capExceeded = validateErrandsCap(20, 20, 30);
    expect(capExceeded).toEqual({
      withinCap: false,
      totalMinutes: 40,
      excessMinutes: 10,
    });
  });

  it('enforces single-use 15m focus extension and rollover split threshold', () => {
    const freshSession: FocusSession = {
      id: 'fs-1',
      task_id: 't1',
      started_at: '2026-12-20T08:30:00Z',
      ended_at: null,
      planned_minutes: 45,
      actual_minutes: 0,
      extensions_used: 0,
      focus_breaks_count: 0,
      outcome: null,
    };
    expect(canUseFocusExtension(freshSession)).toBe(true);
    expect(
      canUseFocusExtension({ ...freshSession, extensions_used: 1 }),
    ).toBe(false);
    expect(
      canUseFocusExtension({ ...freshSession, outcome: 'stopped_at_limit' }),
    ).toBe(false);

    expect(isRolloverSplitRecommended({ rollover_count: 1 })).toBe(false);
    expect(isRolloverSplitRecommended({ rollover_count: 2 })).toBe(true);
    expect(isRolloverSplitRecommended({ rollover_count: 4 })).toBe(true);
  });
});
