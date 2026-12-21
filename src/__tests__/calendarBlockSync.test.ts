import { describe, expect, it, vi } from 'vitest';
import { getUnsyncedScheduledTasks } from '../lib/calendarSyncHelpers';
import { createEmptySnapshot } from '../lib/seedData';
import { validateAppSnapshot } from '../services/localStorageRepository';
import {
  runSyncBatchCalendarBlocks,
  type CalendarBlockSyncIssue,
} from '../store/SprintContext';
import type { AppSnapshot, CalendarSyncState, Task } from '../types';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    user_id: 'local-user',
    sprint_id: 'sprint-1',
    title: 'משימה לדוגמה',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'תוצר מוכן',
    first_micro_step: 'פתיחת קובץ',
    estimated_minutes: 45,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: '2026-12-21T09:00:00',
    scheduled_end: '2026-12-21T10:00:00',
    google_event_id: null,
    created_at: '2026-12-20T18:00:00.000Z',
    updated_at: '2026-12-20T18:00:00.000Z',
    ...overrides,
  };
}

function makeSnapshot(tasks: Task[]): AppSnapshot {
  const base = createEmptySnapshot();
  return {
    ...base,
    settings: {
      ...base.settings,
      write_calendar_id: 'sprint-cal-id',
    },
    tasks,
  };
}

describe('getUnsyncedScheduledTasks', () => {
  it('returns only non-done scheduled tasks without google_event_id ending on or after start of today', () => {
    const now = new Date(2026, 11, 21, 14, 0, 0); // 2026-12-21 14:00 local

    const tasks: Task[] = [
      makeTask({
        id: 'today-earlier',
        scheduled_start: '2026-12-21T08:00:00',
        scheduled_end: '2026-12-21T09:00:00',
        google_event_id: null,
      }),
      makeTask({
        id: 'future-unsynced',
        scheduled_start: '2026-12-22T11:00:00',
        scheduled_end: '2026-12-22T12:00:00',
        google_event_id: null,
      }),
      makeTask({
        id: 'yesterday-past',
        scheduled_start: '2026-12-20T22:00:00',
        scheduled_end: '2026-12-20T23:30:00',
        google_event_id: null,
      }),
      makeTask({
        id: 'already-synced',
        scheduled_start: '2026-12-21T15:00:00',
        scheduled_end: '2026-12-21T16:00:00',
        google_event_id: 'gcal-ev-1',
      }),
      makeTask({
        id: 'done-task',
        status: 'done',
        scheduled_start: '2026-12-21T16:00:00',
        scheduled_end: '2026-12-21T17:00:00',
        google_event_id: null,
      }),
      makeTask({
        id: 'unscheduled-task',
        scheduled_start: null,
        scheduled_end: null,
        google_event_id: null,
      }),
    ];

    const result = getUnsyncedScheduledTasks(tasks, now);
    expect(result.map((t) => t.id)).toEqual(['today-earlier', 'future-unsynced']);
  });
});

describe('runSyncBatchCalendarBlocks', () => {
  const defaultSyncState: CalendarSyncState = {
    status: 'synced',
    last_synced_at: null,
    sync_token: null,
    error_message: null,
  };

  it('tries silent refresh when disconnected but previously connected, and clears issue on success', async () => {
    const task1 = makeTask({ id: 't-1' });
    const task2 = makeTask({
      id: 't-2',
      scheduled_start: '2026-12-21T11:00:00',
      scheduled_end: '2026-12-21T12:00:00',
    });
    let snapshot = makeSnapshot([task1, task2]);
    let connected = false;
    let issue: CalendarBlockSyncIssue | null = {
      message: 'שגיאה ישנה',
      failedTaskIds: ['t-1'],
    };

    const trySilentRefresh = vi.fn(async () => {
      connected = true;
      return true;
    });
    const upsertSprintBlock = vi.fn(async (task: Task) => `ev-${task.id}`);
    const commitSnapshot = vi.fn(
      async (updater: (prev: AppSnapshot) => AppSnapshot) => {
        snapshot = updater(snapshot);
        return true;
      },
    );
    const setCalendarBlockSyncIssue = vi.fn(
      (next: CalendarBlockSyncIssue | null) => {
        issue = next;
      },
    );

    const res = await runSyncBatchCalendarBlocks([task1, task2], [], {
      commitSnapshot,
      getSnapshot: () => snapshot,
      setCalendarSync: vi.fn(),
      setCalendarBlockSyncIssue,
      calendarService: {
        isConnected: () => connected,
        wasPreviouslyConnected: () => true,
        trySilentRefresh,
        deleteSprintBlock: vi.fn(async () => undefined),
        upsertSprintBlock,
        getWriteCalendarId: () => 'sprint-cal-id',
        getSyncState: () => defaultSyncState,
      },
    });

    expect(trySilentRefresh).toHaveBeenCalledTimes(1);
    expect(upsertSprintBlock).toHaveBeenCalledTimes(2);
    expect(res.uploaded).toBe(2);
    expect(res.failed).toBe(0);
    expect(issue).toBeNull();
    expect(snapshot.tasks.find((t) => t.id === 't-1')?.google_event_id).toBe(
      'ev-t-1',
    );
    expect(snapshot.tasks.find((t) => t.id === 't-2')?.google_event_id).toBe(
      'ev-t-2',
    );
  });

  it('records disconnected issue without throwing when silent refresh fails', async () => {
    const task1 = makeTask({ id: 't-1' });
    const snapshot = makeSnapshot([task1]);
    let issue: CalendarBlockSyncIssue | null = null;
    const trySilentRefresh = vi.fn(async () => false);

    const res = await runSyncBatchCalendarBlocks([task1], [], {
      commitSnapshot: vi.fn(async () => true),
      getSnapshot: () => snapshot,
      setCalendarSync: vi.fn(),
      setCalendarBlockSyncIssue: (next) => {
        issue = next;
      },
      calendarService: {
        isConnected: () => false,
        wasPreviouslyConnected: () => true,
        trySilentRefresh,
        deleteSprintBlock: vi.fn(async () => undefined),
        upsertSprintBlock: vi.fn(async () => 'should-not-run'),
        getWriteCalendarId: () => 'sprint-cal-id',
        getSyncState: () => ({ ...defaultSyncState, status: 'needs_reconnect' }),
      },
    });

    expect(trySilentRefresh).toHaveBeenCalledTimes(1);
    expect(res.uploaded).toBe(0);
    expect(res.failed).toBe(1);
    expect(res.failures).toEqual([{ taskId: 't-1', reason: 'לא מחובר' }]);
    expect(issue).not.toBeNull();
    expect(issue!.failedTaskIds).toEqual(['t-1']);
    expect(issue!.isDisconnected).toBe(true);
  });

  it('collects per-task errors while saving succeeded event IDs and populates calendarBlockSyncIssue', async () => {
    const taskOk = makeTask({ id: 't-ok' });
    const taskFail = makeTask({
      id: 't-fail',
      scheduled_start: '2026-12-21T13:00:00',
      scheduled_end: '2026-12-21T14:00:00',
    });
    let snapshot = makeSnapshot([taskOk, taskFail]);
    let issue: CalendarBlockSyncIssue | null = null;

    const upsertSprintBlock = vi.fn(async (task: Task) => {
      if (task.id === 't-fail') {
        throw new Error('Quota exceeded');
      }
      return 'ev-ok';
    });

    const res = await runSyncBatchCalendarBlocks([taskOk, taskFail], [], {
      commitSnapshot: vi.fn(async (updater) => {
        snapshot = updater(snapshot);
        return true;
      }),
      getSnapshot: () => snapshot,
      setCalendarSync: vi.fn(),
      setCalendarBlockSyncIssue: (next) => {
        issue = next;
      },
      calendarService: {
        isConnected: () => true,
        wasPreviouslyConnected: () => true,
        trySilentRefresh: vi.fn(async () => true),
        deleteSprintBlock: vi.fn(async () => undefined),
        upsertSprintBlock,
        getWriteCalendarId: () => 'sprint-cal-id',
        getSyncState: () => defaultSyncState,
      },
    });

    expect(res.uploaded).toBe(1);
    expect(res.failed).toBe(1);
    expect(res.failures).toEqual([
      { taskId: 't-fail', reason: 'Quota exceeded' },
    ]);
    expect(snapshot.tasks.find((t) => t.id === 't-ok')?.google_event_id).toBe(
      'ev-ok',
    );
    expect(
      snapshot.tasks.find((t) => t.id === 't-fail')?.google_event_id,
    ).toBeNull();
    expect(issue).not.toBeNull();
    expect(issue!.failedTaskIds).toEqual(['t-fail']);
    expect(issue!.isDisconnected).toBe(false);
  });
});

describe('NotificationSettings calendar_weekly_reminders backwards compatibility', () => {
  it('validates legacy snapshots without calendar_weekly_reminders and preserves boolean values', () => {
    const legacy = createEmptySnapshot();
    const validatedLegacy = validateAppSnapshot(legacy);
    expect(validatedLegacy).not.toBeNull();
    expect(
      validatedLegacy!.settings.notifications.calendar_weekly_reminders,
    ).toBeUndefined();

    const withReminders = createEmptySnapshot();
    withReminders.settings.notifications.calendar_weekly_reminders = true;
    const validatedEnabled = validateAppSnapshot(withReminders);
    expect(validatedEnabled).not.toBeNull();
    expect(
      validatedEnabled!.settings.notifications.calendar_weekly_reminders,
    ).toBe(true);
  });
});
