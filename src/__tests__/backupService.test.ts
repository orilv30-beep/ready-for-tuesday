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
  SYNC_META_STORAGE_KEY,
} from '../services/googleCalendarService';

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
      SYNC_META_STORAGE_KEY,
      JSON.stringify({
        has_connected_before: true,
        last_synced_at: '2026-12-20T09:00:00.000Z',
        accessToken: 'ya29.SECRET_DO_NOT_EXPORT',
        access_token: 'ya29.SECRET_2',
        nested: { refreshToken: 'secret-refresh' },
      }),
    );

    const extras = readBackupExtrasFromStorage(storage);
    const payload = createBackupPayload(snapshot, extras);
    const serialized = serializeBackup(payload);

    expect(serialized).not.toContain('ya29.SECRET_DO_NOT_EXPORT');
    expect(serialized).not.toContain('ya29.SECRET_2');
    expect(serialized).not.toContain('secret-refresh');

    // Applying extras to a clean storage preserves client ID and safe metadata only
    const targetStorage = createMemoryStorage();
    applyBackupExtrasToStorage(payload.extras, targetStorage);
    expect(targetStorage.getItem(CLIENT_ID_STORAGE_KEY)).toBe(
      '999888-safe.apps.googleusercontent.com',
    );
    expect(targetStorage.getItem(SYNC_META_STORAGE_KEY)).not.toContain(
      'accessToken',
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
});
