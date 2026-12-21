import { describe, expect, it, vi } from 'vitest';
import {
  classifyDriveError,
  clearLocalSnapshotMeta,
  CLOUD_STATE_FILENAME,
  decideCloudSyncAction,
  downloadCloudState,
  isSnapshotEffectivelyEmpty,
  loadLocalSnapshotMeta,
  mergeLocalCalendarCache,
  saveLocalSnapshotMeta,
  SNAPSHOT_META_STORAGE_KEY,
  stripTransientCalendarEvents,
  uploadCloudState,
  type CloudStateEnvelope,
} from '../services/googleDriveSyncService';
import {
  createEmptySnapshot,
  createExampleSprintSnapshot,
} from '../lib/seedData';
import type { Task } from '../types';

function makeUserTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-user-1',
    user_id: 'local-user',
    sprint_id: 'sprint-real-1',
    title: 'משימת משתמש אמיתית',
    hat: 'teaching',
    tier: 'must_this_week',
    energy_slot: 'morning_peak',
    done_definition: 'מוכן',
    first_micro_step: 'לפתוח קובץ',
    estimated_minutes: 30,
    actual_minutes: 0,
    status: 'planned',
    rollover_count: 0,
    scheduled_start: null,
    scheduled_end: null,
    google_event_id: null,
    created_at: '2026-12-20T08:00:00.000Z',
    updated_at: '2026-12-20T08:00:00.000Z',
    ...overrides,
  };
}

function makeEnvelope(
  snapshot = createEmptySnapshot(),
  updatedAt = '2026-12-20T10:00:00.000Z',
): CloudStateEnvelope {
  return {
    schemaVersion: 1,
    updatedAt,
    deviceId: 'dev-1',
    snapshot,
  };
}

describe('googleDriveSyncService pure helpers', () => {
  it('treats empty and sample-only snapshots as effectively empty', () => {
    expect(isSnapshotEffectivelyEmpty(createEmptySnapshot())).toBe(true);
    expect(isSnapshotEffectivelyEmpty(createExampleSprintSnapshot())).toBe(true);

    const withTask = createEmptySnapshot();
    withTask.tasks = [makeUserTask()];
    expect(isSnapshotEffectivelyEmpty(withTask)).toBe(false);

    const withRealSprint = createEmptySnapshot();
    withRealSprint.activeSprint = {
      id: 'sprint-real-1',
      user_id: 'local-user',
      week_start_date: '2026-12-20',
      status: 'active',
      has_active_studio_project: false,
      anchor_task_id: null,
      motzash_completed_at: '2026-12-20T08:00:00.000Z',
      completed_at: null,
    };
    expect(isSnapshotEffectivelyEmpty(withRealSprint)).toBe(false);
  });

  it('always pulls when local device is empty/sample-only and cloud has real data', () => {
    const remoteSnapshot = createEmptySnapshot();
    remoteSnapshot.tasks = [makeUserTask()];

    expect(
      decideCloudSyncAction({
        localSnapshot: createEmptySnapshot(),
        localUpdatedAt: '2026-12-25T10:00:00.000Z', // even if newer clock!
        remoteEnvelope: makeEnvelope(remoteSnapshot, '2026-12-20T10:00:00.000Z'),
      }),
    ).toBe('pull');

    expect(
      decideCloudSyncAction({
        localSnapshot: createExampleSprintSnapshot(),
        localUpdatedAt: null,
        remoteEnvelope: makeEnvelope(remoteSnapshot, '2026-12-20T10:00:00.000Z'),
      }),
    ).toBe('pull');
  });

  it('pushes non-empty local data when remote is missing or empty, and compares timestamps otherwise', () => {
    const local = createEmptySnapshot();
    local.tasks = [makeUserTask()];

    expect(
      decideCloudSyncAction({
        localSnapshot: local,
        localUpdatedAt: '2026-12-20T10:00:00.000Z',
        remoteEnvelope: null,
      }),
    ).toBe('push');

    expect(
      decideCloudSyncAction({
        localSnapshot: createEmptySnapshot(),
        localUpdatedAt: null,
        remoteEnvelope: null,
      }),
    ).toBe('noop');

    const remote = createEmptySnapshot();
    remote.tasks = [makeUserTask({ id: 'task-remote-1' })];

    expect(
      decideCloudSyncAction({
        localSnapshot: local,
        localUpdatedAt: '2026-12-20T09:00:00.000Z',
        remoteEnvelope: makeEnvelope(remote, '2026-12-20T10:00:00.000Z'),
      }),
    ).toBe('pull');

    expect(
      decideCloudSyncAction({
        localSnapshot: local,
        localUpdatedAt: '2026-12-20T11:00:00.000Z',
        remoteEnvelope: makeEnvelope(remote, '2026-12-20T10:00:00.000Z'),
      }),
    ).toBe('push');

    expect(
      decideCloudSyncAction({
        localSnapshot: local,
        localUpdatedAt: '2026-12-20T10:00:00.000Z',
        remoteEnvelope: makeEnvelope(remote, '2026-12-20T10:00:00.000Z'),
      }),
    ).toBe('noop');
  });

  it('strips transient Google Calendar cache on upload and preserves local cache on pull merge', () => {
    const local = createEmptySnapshot();
    local.externalEvents = [
      {
        id: 'manual-1',
        source: 'google_external',
        calendar_id: 'manual',
        title: 'חסימה ידנית',
        start: '2026-12-20T10:00:00',
        end: '2026-12-20T11:00:00',
        is_locked: true,
      },
      {
        id: 'gcal:primary:evt-1',
        source: 'google_external',
        calendar_id: 'primary',
        title: 'פגישה מיומן גוגל',
        start: '2026-12-20T12:00:00Z',
        end: '2026-12-20T13:00:00Z',
        is_locked: true,
      },
    ];

    const stripped = stripTransientCalendarEvents(local);
    expect(stripped.externalEvents).toHaveLength(1);
    expect(stripped.externalEvents[0]?.id).toBe('manual-1');

    const remote = createEmptySnapshot();
    remote.externalEvents = [
      {
        id: 'manual-remote',
        source: 'google_external',
        calendar_id: 'manual',
        title: 'חסימה מרחוק',
        start: '2026-12-21T10:00:00',
        end: '2026-12-21T11:00:00',
        is_locked: true,
      },
    ];

    const merged = mergeLocalCalendarCache(remote, local);
    expect(merged.externalEvents.map((ev) => ev.id)).toEqual([
      'manual-remote',
      'gcal:primary:evt-1',
    ]);
  });

  it('preserves a running local activeFocusSession (and its missing task) on remote pull, but not a paused session', () => {
    const focusTask = makeUserTask({ id: 'task-focus-local', title: 'משימת פוקוס פעילה' });
    const runningSession = {
      id: 'session-1',
      task_id: focusTask.id,
      started_at: '2026-12-21T08:00:00.000Z',
      ended_at: null,
      planned_minutes: 25,
      actual_minutes: 0,
      extensions_used: 0 as const,
      focus_breaks_count: 0,
      outcome: null,
      paused_at: null,
    };

    const localRunning = createEmptySnapshot();
    localRunning.tasks = [focusTask];
    localRunning.activeFocusSession = runningSession;

    const remoteEmptyFocus = createEmptySnapshot();
    remoteEmptyFocus.activeFocusSession = null;

    const mergedRunning = mergeLocalCalendarCache(remoteEmptyFocus, localRunning);
    expect(mergedRunning.activeFocusSession).toEqual(runningSession);
    expect(mergedRunning.tasks.some((t) => t.id === focusTask.id)).toBe(true);

    const localPaused = createEmptySnapshot();
    localPaused.tasks = [focusTask];
    localPaused.activeFocusSession = {
      ...runningSession,
      paused_at: '2026-12-21T08:05:00.000Z',
    };

    const mergedPaused = mergeLocalCalendarCache(remoteEmptyFocus, localPaused);
    expect(mergedPaused.activeFocusSession).toBeNull();
    expect(mergedPaused.tasks.some((t) => t.id === focusTask.id)).toBe(false);
  });

  it('classifies Drive API disabled and insufficient permission errors distinctly', () => {
    const disabled = classifyDriveError(403, {
      error: {
        message: 'Google Drive API has not been used in project 123 or it is disabled.',
        errors: [{ reason: 'accessNotConfigured' }],
      },
    });
    expect(disabled.kind).toBe('needs_drive_api');

    const missingScope = classifyDriveError(403, {
      error: {
        message: 'Request had insufficient authentication scopes.',
        errors: [{ reason: 'insufficientPermissions' }],
      },
    });
    expect(missingScope.kind).toBe('needs_scope');

    expect(classifyDriveError(401, {}).kind).toBe('needs_scope');
    expect(classifyDriveError(500, {}).kind).toBe('error');
  });
});

describe('googleDriveSyncService HTTP operations', () => {
  it('downloads and validates an existing cloud state file from appDataFolder', async () => {
    const snapshot = createEmptySnapshot();
    snapshot.tasks = [makeUserTask()];
    const envelope = makeEnvelope(snapshot);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ files: [{ id: 'file-123' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(envelope), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const result = await downloadCloudState('tok-1', fetchMock);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.fileId).toBe('file-123');
      expect(result.data.envelope?.snapshot.tasks).toHaveLength(1);
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('spaces=appDataFolder');
  });

  it('uses multipart POST to create a new file and PATCH media to update an existing file', async () => {
    const snapshot = createEmptySnapshot();
    snapshot.tasks = [makeUserTask()];
    const envelope = makeEnvelope(snapshot);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'new-file-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'new-file-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const createRes = await uploadCloudState('tok-1', envelope, null, fetchMock);
    expect(createRes).toEqual({ ok: true, data: 'new-file-1' });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('uploadType=multipart');
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toContain(CLOUD_STATE_FILENAME);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');

    const updateRes = await uploadCloudState('tok-1', envelope, 'new-file-1', fetchMock);
    expect(updateRes).toEqual({ ok: true, data: 'new-file-1' });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('uploadType=media');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH');
  });

  it('sets keepalive=true only on small payloads and omits it above 60KB', async () => {
    const smallSnapshot = createEmptySnapshot();
    smallSnapshot.tasks = [makeUserTask()];
    const smallEnvelope = makeEnvelope(smallSnapshot);

    const largeSnapshot = createEmptySnapshot();
    largeSnapshot.tasks = [
      makeUserTask({
        done_definition: 'א'.repeat(35_000), // > 60KB in UTF-8
      }),
    ];
    const largeEnvelope = makeEnvelope(largeSnapshot);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'file-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'file-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await uploadCloudState('tok-1', smallEnvelope, 'file-1', fetchMock, {
      keepalive: true,
    });
    expect(fetchMock.mock.calls[0]?.[1]?.keepalive).toBe(true);

    await uploadCloudState('tok-1', largeEnvelope, 'file-1', fetchMock, {
      keepalive: true,
    });
    expect(fetchMock.mock.calls[1]?.[1]?.keepalive).toBeUndefined();
  });

  it('clears saved local snapshot metadata cleanly', () => {
    const store = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k) => store.get(k) ?? null,
      key: (i) => Array.from(store.keys())[i] ?? null,
      removeItem: (k) => {
        store.delete(k);
      },
      setItem: (k, v) => {
        store.set(k, v);
      },
    };

    saveLocalSnapshotMeta('2026-12-21T08:00:00.000Z', storage);
    expect(loadLocalSnapshotMeta(storage).updatedAt).toBe(
      '2026-12-21T08:00:00.000Z',
    );
    clearLocalSnapshotMeta(storage);
    expect(storage.getItem(SNAPSHOT_META_STORAGE_KEY)).toBeNull();
    expect(loadLocalSnapshotMeta(storage).updatedAt).toBeNull();
  });
});
