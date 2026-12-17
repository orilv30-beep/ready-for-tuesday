import { describe, expect, it } from 'vitest';
import {
  applyBackupExtrasToStorage,
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  buildBackupFilename,
  createBackupPayload,
  parseAndValidateBackup,
  readBackupExtrasFromStorage,
  serializeBackup,
} from '../lib/backupService';
import { createExampleSprintSnapshot } from '../lib/seedData';
import {
  CLIENT_ID_STORAGE_KEY,
  REFRESH_BLOB_STORAGE_KEY,
  SYNC_META_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
} from '../services/googleCalendarService';
import { validateAppSnapshot } from '../services/localStorageRepository';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('backupService', () => {
  it('builds a dated JSON filename in YYYY-MM-DD format', () => {
    const filename = buildBackupFilename(new Date(2026, 11, 14, 15, 30));
    expect(filename).toBe('ready-for-tuesday-backup-2026-12-14.json');
  });

  it('round-trips export -> import producing identical snapshot data and accurate summary', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    snapshot.settings.notifications.enabled = true;
    snapshot.settings.notifications.motzash_planning_time = '20:30';
    snapshot.settings.notifications.focus_start_enabled = true;
    snapshot.settings.notifications.focus_start_time = '09:00';

    const payload = createBackupPayload(
      snapshot,
      {
        googleClientId: '123456-test.apps.googleusercontent.com',
        googleCalendarMeta: {
          has_connected_before: true,
          last_synced_at: '2026-12-20T08:00:00.000Z',
          write_calendar_id: 'sprint-cal',
        },
      },
      new Date('2026-12-20T10:00:00.000Z'),
    );

    expect(payload.app).toBe(BACKUP_APP_ID);
    expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);

    const json = serializeBackup(payload);
    const parsed = parseAndValidateBackup(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.snapshot).toEqual(snapshot);
    expect(parsed.payload.extras?.googleClientId).toBe(
      '123456-test.apps.googleusercontent.com',
    );
    expect(parsed.summary.hasActiveSprint).toBe(true);
    expect(parsed.summary.tasksCount).toBe(snapshot.tasks.length);
    expect(parsed.summary.templatesCount).toBe(snapshot.templates.length);
    expect(parsed.summary.parkingLotCount).toBe(snapshot.parkingLot.length);
    expect(parsed.summary.nightLogsCount).toBe(snapshot.nightLogs.length);
  });

  it('never exports Google OAuth access tokens even if accidentally present in metadata', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    const storage = createMemoryStorage();
    storage.setItem(
      CLIENT_ID_STORAGE_KEY,
      '999888-safe.apps.googleusercontent.com',
    );
    storage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'ya29.LOCALSTORAGE_PERSISTED_SECRET',
        expiresAtMs: Date.now() + 3600_000,
      }),
    );
    storage.setItem(
      REFRESH_BLOB_STORAGE_KEY,
      'synthetic-encrypted-refresh-blob-do-not-export',
    );
    storage.setItem(
      SYNC_META_STORAGE_KEY,
      JSON.stringify({
        has_connected_before: true,
        last_synced_at: '2026-12-20T09:00:00.000Z',
        accessToken: 'ya29.SECRET_DO_NOT_EXPORT',
        access_token: 'ya29.SECRET_2',
        refresh_blob: 'synthetic-meta-refresh-blob-secret',
        [TOKEN_STORAGE_KEY]: 'ya29.NESTED_KEY_SECRET',
        [REFRESH_BLOB_STORAGE_KEY]: 'synthetic-nested-key-refresh-blob',
        nested: {
          refreshToken: 'secret-refresh',
          refreshBlob: 'synthetic-camel-refresh-blob',
        },
      }),
    );

    const extras = readBackupExtrasFromStorage(storage);
    const payload = createBackupPayload(snapshot, extras);
    const serialized = serializeBackup(payload);

    expect(serialized).not.toContain('ya29.LOCALSTORAGE_PERSISTED_SECRET');
    expect(serialized).not.toContain('ya29.SECRET_DO_NOT_EXPORT');
    expect(serialized).not.toContain('ya29.SECRET_2');
    expect(serialized).not.toContain('ya29.NESTED_KEY_SECRET');
    expect(serialized).not.toContain('secret-refresh');
    expect(serialized).not.toContain(TOKEN_STORAGE_KEY);
    expect(serialized).not.toContain('synthetic-encrypted-refresh-blob-do-not-export');
    expect(serialized).not.toContain('synthetic-meta-refresh-blob-secret');
    expect(serialized).not.toContain('synthetic-nested-key-refresh-blob');
    expect(serialized).not.toContain('synthetic-camel-refresh-blob');
    expect(serialized).not.toContain(REFRESH_BLOB_STORAGE_KEY);

    // Applying extras to a clean storage preserves client ID, safe metadata, and leaves existing refresh blob untouched
    const targetStorage = createMemoryStorage();
    targetStorage.setItem(
      REFRESH_BLOB_STORAGE_KEY,
      'synthetic-existing-target-blob',
    );
    applyBackupExtrasToStorage(payload.extras, targetStorage);
    expect(targetStorage.getItem(CLIENT_ID_STORAGE_KEY)).toBe(
      '999888-safe.apps.googleusercontent.com',
    );
    expect(targetStorage.getItem(SYNC_META_STORAGE_KEY)).not.toContain(
      'accessToken',
    );
    expect(targetStorage.getItem(REFRESH_BLOB_STORAGE_KEY)).toBe(
      'synthetic-existing-target-blob',
    );
  });

  it('rejects invalid files with clear Hebrew error messages', () => {
    expect(parseAndValidateBackup('')).toEqual({
      ok: false,
      error: expect.stringContaining('ריק'),
    });

    expect(parseAndValidateBackup('{not valid json')).toEqual({
      ok: false,
      error: expect.stringContaining('JSON'),
    });

    expect(parseAndValidateBackup(JSON.stringify({ hello: 'world' }))).toEqual({
      ok: false,
      error: expect.stringContaining('מוכן לשלישי'),
    });

    const snapshot = createExampleSprintSnapshot('2026-12-20');
    expect(
      parseAndValidateBackup(
        JSON.stringify({
          app: BACKUP_APP_ID,
          schemaVersion: 99,
          exportedAt: '2026-12-20T10:00:00.000Z',
          snapshot,
        }),
      ),
    ).toEqual({
      ok: false,
      error: expect.stringContaining('גרסת'),
    });

    expect(
      parseAndValidateBackup(
        JSON.stringify({
          app: BACKUP_APP_ID,
          schemaVersion: BACKUP_SCHEMA_VERSION,
          exportedAt: '2026-12-20T10:00:00.000Z',
          snapshot: { settings: 'broken' },
        }),
      ),
    ).toEqual({
      ok: false,
      error: expect.stringContaining('פגומים'),
    });
  });

  it('preserves taskBank customItems and hiddenBuiltinIds across export -> import round-trip', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    snapshot.taskBank = {
      customItems: [
        {
          id: 'bank-custom-1',
          title: 'הכנת דף סיכום לבגרות',
          category: 'school',
          group: "בגרות אזרחות יב'",
          estimated_minutes: 40,
          hat: 'teaching',
          tier: 'must_this_week',
          done_definition: 'הושלם כשהדף מוכן להדפסה',
          first_micro_step: 'לפתוח את קובץ המושגים',
          class_tag: "אזרחות יב'",
          builtin: false,
        },
      ],
      hiddenBuiltinIds: [
        'bank-school-printing',
        'bank-studio-guitar-practice',
      ],
    };

    const payload = createBackupPayload(
      snapshot,
      undefined,
      new Date('2026-12-20T10:00:00.000Z'),
    );
    expect(payload.schemaVersion).toBe(1);

    const parsed = parseAndValidateBackup(serializeBackup(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.snapshot.taskBank).toEqual(snapshot.taskBank);
    expect(parsed.summary.customBankItemsCount).toBe(1);
    expect(parsed.summary.hiddenBankItemsCount).toBe(2);
  });

  it('loads legacy backups without taskBank field cleanly with empty defaults', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    const legacySnapshot = { ...snapshot };
    delete legacySnapshot.taskBank;

    const legacyJson = JSON.stringify({
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-20T10:00:00.000Z',
      snapshot: legacySnapshot,
    });

    const parsed = parseAndValidateBackup(legacyJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.snapshot.taskBank).toEqual({
      customItems: [],
      hiddenBuiltinIds: [],
    });
    expect(parsed.summary.customBankItemsCount).toBe(0);
    expect(parsed.summary.hiddenBankItemsCount).toBe(0);
  });

  it('rejects backups with malformed taskBank customItems without crashing', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    const invalidJson = JSON.stringify({
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-20T10:00:00.000Z',
      snapshot: {
        ...snapshot,
        taskBank: {
          customItems: [
            {
              id: 'bad-item',
              title: '',
              category: 'invalid-category',
              group: 'קבוצה',
              estimated_minutes: 999,
              hat: 'teaching',
              tier: 'must_this_week',
              done_definition: 'מוכן',
              first_micro_step: 'התחלה',
              builtin: false,
            },
          ],
          hiddenBuiltinIds: [],
        },
      },
    });

    const parsed = parseAndValidateBackup(invalidJson);
    expect(parsed.ok).toBe(false);
  });

  it('preserves optional rolled_* task fields across repository validation and backup round-trip, and loads legacy tasks without them', () => {
    const snapshot = createExampleSprintSnapshot('2026-12-20');
    const [firstTask, secondTask, ...restTasks] = snapshot.tasks;
    expect(firstTask).toBeDefined();
    expect(secondTask).toBeDefined();

    // Legacy snapshot/backup where no task has rolled_* fields
    const legacySnapshot = {
      ...snapshot,
      tasks: snapshot.tasks.map((task) => {
        const copy = { ...task };
        delete copy.rolled_from_sprint_id;
        delete copy.rolled_scheduled_start;
        delete copy.rolled_scheduled_end;
        return copy;
      }),
    };
    const validatedLegacy = validateAppSnapshot(legacySnapshot);
    expect(validatedLegacy).not.toBeNull();
    expect(validatedLegacy?.tasks[0]?.rolled_from_sprint_id).toBeUndefined();

    const legacyParsed = parseAndValidateBackup(
      JSON.stringify({
        app: BACKUP_APP_ID,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: '2026-12-20T10:00:00.000Z',
        snapshot: legacySnapshot,
      }),
    );
    expect(legacyParsed.ok).toBe(true);

    // Snapshot with rolled_* fields (both scheduled and unscheduled/null)
    const rolledSnapshot = {
      ...snapshot,
      tasks: [
        {
          ...firstTask!,
          sprint_id: null,
          status: 'backlog' as const,
          scheduled_start: null,
          scheduled_end: null,
          rolled_from_sprint_id: 'sprint-closed-1',
          rolled_scheduled_start: '2026-12-21T09:00:00',
          rolled_scheduled_end: '2026-12-21T10:30:00',
        },
        {
          ...secondTask!,
          sprint_id: null,
          status: 'backlog' as const,
          scheduled_start: null,
          scheduled_end: null,
          rolled_from_sprint_id: 'sprint-closed-1',
          rolled_scheduled_start: null,
          rolled_scheduled_end: null,
        },
        ...restTasks,
      ],
    };

    const validatedRolled = validateAppSnapshot(rolledSnapshot);
    expect(validatedRolled).not.toBeNull();
    expect(validatedRolled?.tasks[0]).toMatchObject({
      rolled_from_sprint_id: 'sprint-closed-1',
      rolled_scheduled_start: '2026-12-21T09:00:00',
      rolled_scheduled_end: '2026-12-21T10:30:00',
    });
    expect(validatedRolled?.tasks[1]).toMatchObject({
      rolled_from_sprint_id: 'sprint-closed-1',
      rolled_scheduled_start: null,
      rolled_scheduled_end: null,
    });

    const payload = createBackupPayload(
      rolledSnapshot,
      undefined,
      new Date('2026-12-21T21:00:00.000Z'),
    );
    const parsed = parseAndValidateBackup(serializeBackup(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.payload.snapshot.tasks[0]).toMatchObject({
      rolled_from_sprint_id: 'sprint-closed-1',
      rolled_scheduled_start: '2026-12-21T09:00:00',
      rolled_scheduled_end: '2026-12-21T10:30:00',
    });
    expect(parsed.payload.snapshot.tasks[1]).toMatchObject({
      rolled_from_sprint_id: 'sprint-closed-1',
      rolled_scheduled_start: null,
      rolled_scheduled_end: null,
    });
  });
});
