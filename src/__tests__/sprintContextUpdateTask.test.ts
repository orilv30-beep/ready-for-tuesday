import { describe, expect, it, vi } from 'vitest';
import { createEmptySnapshot } from '../lib/seedData';
import { runUpdateTask } from '../store/SprintContext';
import type { AppSnapshot, Task } from '../types';

function makeScheduledTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: 'local-user',
    sprint_id: 'sprint-1',
    title: 'בדיקת מבחנים',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: '20 מבחנים בדוקים',
    first_micro_step: 'פתיחת תיקייה',
    estimated_minutes: 60,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: '2026-12-20T09:00:00.000Z',
    scheduled_end: '2026-12-20T10:00:00.000Z',
    google_event_id: 'gcal-ev-1',
    created_at: '2026-12-19T18:00:00.000Z',
    updated_at: '2026-12-19T18:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(tasks: Task[], writeCalendarId: string | null = 'sprint-cal-id'): AppSnapshot {
  const base = createEmptySnapshot();
  return {
    ...base,
    settings: {
      ...base.settings,
      write_calendar_id: writeCalendarId,
    },
    tasks,
  };
}

describe('runUpdateTask sprint block calendar refresh', () => {
  it('refreshes the Google Calendar sprint block when editing a scheduled task with google_event_id', async () => {
    let snapshot = makeSnapshot([makeScheduledTask()]);
    const commitSnapshot = vi.fn(
      async (updater: (prev: AppSnapshot) => AppSnapshot) => {
        snapshot = updater(snapshot);
        return true;
      },
    );
    const scheduleWeekSummarySync = vi.fn();
    const upsertSprintBlock = vi.fn(async () => 'gcal-ev-1');
    const calendarService = {
      isConnected: vi.fn(() => true),
      wasPreviouslyConnected: vi.fn(() => true),
      upsertSprintBlock,
    };

    await runUpdateTask(
      'task-1',
      {
        title: 'כותרת חדשה',
        hat: 'studio',
        done_definition: 'הגדרת סיום חדשה',
        first_micro_step: 'צעד ראשון חדש',
      },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService,
      },
    );

    expect(upsertSprintBlock).toHaveBeenCalledTimes(1);
    const [syncedTask, writeCalId] = upsertSprintBlock.mock.calls[0] as unknown as [
      Task,
      string | null,
    ];
    expect(syncedTask.title).toBe('כותרת חדשה');
    expect(syncedTask.hat).toBe('studio');
    expect(syncedTask.done_definition).toBe('הגדרת סיום חדשה');
    expect(syncedTask.first_micro_step).toBe('צעד ראשון חדש');
    expect(syncedTask.scheduled_start).toBe('2026-12-20T09:00:00.000Z');
    expect(syncedTask.scheduled_end).toBe('2026-12-20T10:00:00.000Z');
    expect(syncedTask.google_event_id).toBe('gcal-ev-1');
    expect(writeCalId).toBe('sprint-cal-id');
    expect(commitSnapshot).toHaveBeenCalledTimes(1);
    expect(scheduleWeekSummarySync).toHaveBeenCalledTimes(1);
  });

  it('persists the new google_event_id on the task when upsertSprintBlock recreates the event after 404', async () => {
    let snapshot = makeSnapshot([makeScheduledTask()]);
    const commitSnapshot = vi.fn(
      async (updater: (prev: AppSnapshot) => AppSnapshot) => {
        snapshot = updater(snapshot);
        return true;
      },
    );
    const scheduleWeekSummarySync = vi.fn();
    const upsertSprintBlock = vi.fn(async () => 'gcal-ev-recreated');
    const calendarService = {
      isConnected: vi.fn(() => true),
      wasPreviouslyConnected: vi.fn(() => true),
      upsertSprintBlock,
    };

    await runUpdateTask(
      'task-1',
      { title: 'שם מעודכן' },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService,
      },
    );

    expect(upsertSprintBlock).toHaveBeenCalledTimes(1);
    expect(commitSnapshot).toHaveBeenCalledTimes(2);
    expect(snapshot.tasks[0]?.google_event_id).toBe('gcal-ev-recreated');
    expect(snapshot.tasks[0]?.title).toBe('שם מעודכן');
    expect(scheduleWeekSummarySync).toHaveBeenCalledTimes(1);
  });

  it('triggers block refresh when not currently connected if calendar was previously connected (silent refresh path)', async () => {
    let snapshot = makeSnapshot([makeScheduledTask()]);
    const commitSnapshot = vi.fn(
      async (updater: (prev: AppSnapshot) => AppSnapshot) => {
        snapshot = updater(snapshot);
        return true;
      },
    );
    const scheduleWeekSummarySync = vi.fn();
    const upsertSprintBlock = vi.fn(async () => 'gcal-ev-1');
    const calendarService = {
      isConnected: vi.fn(() => false),
      wasPreviouslyConnected: vi.fn(() => true),
      upsertSprintBlock,
    };

    await runUpdateTask(
      'task-1',
      { title: 'רענון שקט' },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService,
      },
    );

    expect(upsertSprintBlock).toHaveBeenCalledTimes(1);
    expect(scheduleWeekSummarySync).toHaveBeenCalledTimes(1);
  });

  it('skips calendar block refresh for unscheduled tasks, missing google_event_id, or disconnected calendar', async () => {
    const unscheduled = makeScheduledTask({
      id: 'task-unscheduled',
      google_event_id: null,
    });
    const noTimes = makeScheduledTask({
      id: 'task-no-times',
      scheduled_start: null,
      scheduled_end: null,
    });
    const scheduled = makeScheduledTask({ id: 'task-scheduled' });
    let snapshot = makeSnapshot([unscheduled, noTimes, scheduled]);
    const commitSnapshot = vi.fn(
      async (updater: (prev: AppSnapshot) => AppSnapshot) => {
        snapshot = updater(snapshot);
        return true;
      },
    );
    const scheduleWeekSummarySync = vi.fn();
    const upsertSprintBlock = vi.fn(async () => 'should-not-run');

    await runUpdateTask(
      'task-unscheduled',
      { title: 'אין מזהה' },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService: {
          isConnected: () => true,
          wasPreviouslyConnected: () => true,
          upsertSprintBlock,
        },
      },
    );
    await runUpdateTask(
      'task-no-times',
      { title: 'אין שעות' },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService: {
          isConnected: () => true,
          wasPreviouslyConnected: () => true,
          upsertSprintBlock,
        },
      },
    );
    await runUpdateTask(
      'task-scheduled',
      { title: 'יומן מנותק' },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService: {
          isConnected: () => false,
          wasPreviouslyConnected: () => false,
          upsertSprintBlock,
        },
      },
    );

    expect(upsertSprintBlock).not.toHaveBeenCalled();
    expect(scheduleWeekSummarySync).toHaveBeenCalledTimes(3);
  });

  it('swallows calendar sync failures silently without rejecting and still schedules week summary sync', async () => {
    let snapshot = makeSnapshot([makeScheduledTask()]);
    const commitSnapshot = vi.fn(
      async (updater: (prev: AppSnapshot) => AppSnapshot) => {
        snapshot = updater(snapshot);
        return true;
      },
    );
    const scheduleWeekSummarySync = vi.fn();
    const upsertSprintBlock = vi.fn(async () => {
      throw new Error('Calendar unavailable');
    });

    await expect(
      runUpdateTask(
        'task-1',
        { title: 'שמור למרות שגיאת יומן' },
        {
          commitSnapshot,
          getSnapshot: () => snapshot,
          scheduleWeekSummarySync,
          calendarService: {
            isConnected: () => true,
            wasPreviouslyConnected: () => true,
            upsertSprintBlock,
          },
        },
      ),
    ).resolves.toBeUndefined();

    expect(snapshot.tasks[0]?.title).toBe('שמור למרות שגיאת יומן');
    expect(upsertSprintBlock).toHaveBeenCalledTimes(1);
    expect(scheduleWeekSummarySync).toHaveBeenCalledTimes(1);
  });

  it('does not call calendar sync or week summary sync if commitSnapshot fails', async () => {
    const snapshot = makeSnapshot([makeScheduledTask()]);
    const commitSnapshot = vi.fn(async () => false);
    const scheduleWeekSummarySync = vi.fn();
    const upsertSprintBlock = vi.fn(async () => 'gcal-ev-1');

    await runUpdateTask(
      'task-1',
      { title: 'לא נשמר' },
      {
        commitSnapshot,
        getSnapshot: () => snapshot,
        scheduleWeekSummarySync,
        calendarService: {
          isConnected: () => true,
          wasPreviouslyConnected: () => true,
          upsertSprintBlock,
        },
      },
    );

    expect(upsertSprintBlock).not.toHaveBeenCalled();
    expect(scheduleWeekSummarySync).not.toHaveBeenCalled();
  });
});
