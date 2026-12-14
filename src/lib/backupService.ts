import type { AppSnapshot } from '../types';
import {
  CLIENT_ID_STORAGE_KEY,
  isValidGoogleClientId,
  LEGACY_TOKEN_SESSION_KEY,
  REFRESH_BLOB_STORAGE_KEY,
  SYNC_META_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
} from '../services/googleCalendarService';
import { validateAppSnapshot } from '../services/localStorageRepository';

export const BACKUP_APP_ID = 'ready-for-tuesday' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;
export const NOTIFICATIONS_FIRED_STORAGE_KEY =
  'ready_for_tuesday_notifications_fired_v1';

const SENSITIVE_TOKEN_KEYS = new Set([
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'refreshBlob',
  'refresh_blob',
  'idToken',
  'id_token',
  'token',
  'oauthToken',
  'expiresAtMs',
  TOKEN_STORAGE_KEY,
  LEGACY_TOKEN_SESSION_KEY,
  REFRESH_BLOB_STORAGE_KEY,
]);

export interface BackupExtras {
  googleClientId?: string | null;
  googleCalendarMeta?: Record<string, unknown> | null;
  notificationsFired?: Record<string, string> | null;
}

export interface BackupPayload {
  app: typeof BACKUP_APP_ID;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  snapshot: AppSnapshot;
  extras?: BackupExtras;
}

export interface BackupSummary {
  exportedAt: string;
  tasksCount: number;
  scheduledBlocksCount: number;
  templatesCount: number;
  parkingLotCount: number;
  focusSessionsCount: number;
  nightLogsCount: number;
  externalEventsCount: number;
  customBankItemsCount: number;
  hiddenBankItemsCount: number;
  schoolPlansCount: number;
  hasActiveSprint: boolean;
}

export type BackupParseResult =
  | { ok: true; payload: BackupPayload; summary: BackupSummary }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripTokenFields(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripTokenFields);
  }
  if (!isRecord(value)) {
    return value;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_TOKEN_KEYS.has(key)) {
      continue;
    }
    cleaned[key] = stripTokenFields(val);
  }
  return cleaned;
}

function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function buildBackupFilename(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  return `ready-for-tuesday-backup-${yyyy}-${mm}-${dd}.json`;
}

export function summarizeBackupPayload(payload: BackupPayload): BackupSummary {
  const { snapshot } = payload;
  const scheduledBlocksCount = snapshot.tasks.filter(
    (t) => Boolean(t.scheduled_start && t.scheduled_end),
  ).length;
  return {
    exportedAt: payload.exportedAt,
    tasksCount: snapshot.tasks.length,
    scheduledBlocksCount,
    templatesCount: snapshot.templates.length,
    parkingLotCount: snapshot.parkingLot.length,
    focusSessionsCount: snapshot.focusSessions.length,
    nightLogsCount: snapshot.nightLogs.length,
    externalEventsCount: snapshot.externalEvents.length,
    customBankItemsCount: snapshot.taskBank?.customItems.length ?? 0,
    hiddenBankItemsCount: snapshot.taskBank?.hiddenBuiltinIds.length ?? 0,
    schoolPlansCount: snapshot.schoolPlans
      ? Object.values(snapshot.schoolPlans).filter((ids) => ids.length > 0).length
      : 0,
    hasActiveSprint: snapshot.activeSprint !== null,
  };
}

function sanitizeExtras(raw?: BackupExtras): BackupExtras | undefined {
  if (!raw) {
    return undefined;
  }
  const result: BackupExtras = {};

  if (typeof raw.googleClientId === 'string') {
    const trimmed = raw.googleClientId.trim();
    if (trimmed && isValidGoogleClientId(trimmed)) {
      result.googleClientId = trimmed;
    }
  }

  if (raw.googleCalendarMeta && isRecord(raw.googleCalendarMeta)) {
    result.googleCalendarMeta = stripTokenFields(raw.googleCalendarMeta) as Record<
      string,
      unknown
    >;
  }

  if (raw.notificationsFired && isRecord(raw.notificationsFired)) {
    const cleanFired: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw.notificationsFired)) {
      if (typeof v === 'string') {
        cleanFired[k] = v;
      }
    }
    if (Object.keys(cleanFired).length > 0) {
      result.notificationsFired = cleanFired;
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

export function createBackupPayload(
  snapshot: AppSnapshot,
  extras?: BackupExtras,
  now: Date = new Date(),
): BackupPayload {
  const validated = validateAppSnapshot(snapshot);
  if (!validated) {
    throw new Error('לא ניתן לייצא נתונים לא תקינים.');
  }
  const cleanedExtras = sanitizeExtras(extras);
  return {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    snapshot: validated,
    ...(cleanedExtras ? { extras: cleanedExtras } : {}),
  };
}

export function serializeBackup(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateBackup(rawJson: string): BackupParseResult {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return {
      ok: false,
      error: 'הקובץ שנבחר ריק או אינו קריא.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson) as unknown;
  } catch {
    return {
      ok: false,
      error: 'הקובץ שנבחר אינו קובץ JSON תקין.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: 'מבנה קובץ הגיבוי אינו תקין.',
    };
  }

  if (parsed.app !== BACKUP_APP_ID) {
    return {
      ok: false,
      error: 'הקובץ שנבחר אינו קובץ גיבוי של "מוכן לשלישי".',
    };
  }

  if (
    typeof parsed.schemaVersion !== 'number' ||
    !Number.isInteger(parsed.schemaVersion) ||
    parsed.schemaVersion !== BACKUP_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: 'גרסת קובץ הגיבוי אינה נתמכת בגרסה זו של האפליקציה.',
    };
  }

  if (typeof parsed.exportedAt !== 'string' || !parsed.exportedAt.trim()) {
    return {
      ok: false,
      error: 'חסר תאריך ייצוא תקין בקובץ הגיבוי.',
    };
  }

  const validatedSnapshot = validateAppSnapshot(parsed.snapshot);
  if (!validatedSnapshot) {
    return {
      ok: false,
      error: 'נתוני האפליקציה בקובץ הגיבוי פגומים או חסרים שדות נדרשים.',
    };
  }

  let validatedExtras: BackupExtras | undefined;
  if (parsed.extras !== undefined && parsed.extras !== null) {
    if (!isRecord(parsed.extras)) {
      return {
        ok: false,
        error: 'שדה הנתונים המשלימים בקובץ הגיבוי אינו תקין.',
      };
    }
    validatedExtras = sanitizeExtras({
      googleClientId:
        typeof parsed.extras.googleClientId === 'string'
          ? parsed.extras.googleClientId
          : null,
      googleCalendarMeta: isRecord(parsed.extras.googleCalendarMeta)
        ? parsed.extras.googleCalendarMeta
        : null,
      notificationsFired: isRecord(parsed.extras.notificationsFired)
        ? (parsed.extras.notificationsFired as Record<string, string>)
        : null,
    });
  }

  const payload: BackupPayload = {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: parsed.exportedAt,
    snapshot: validatedSnapshot,
    ...(validatedExtras ? { extras: validatedExtras } : {}),
  };

  return {
    ok: true,
    payload,
    summary: summarizeBackupPayload(payload),
  };
}

export function readBackupExtrasFromStorage(storage: Storage): BackupExtras {
  const extras: BackupExtras = {};
  try {
    const clientId = (storage.getItem(CLIENT_ID_STORAGE_KEY) ?? '').trim();
    if (clientId && isValidGoogleClientId(clientId)) {
      extras.googleClientId = clientId;
    }
  } catch {
    // Non-fatal
  }

  try {
    const rawMeta = storage.getItem(SYNC_META_STORAGE_KEY);
    if (rawMeta) {
      const parsedMeta = JSON.parse(rawMeta) as unknown;
      if (isRecord(parsedMeta)) {
        extras.googleCalendarMeta = stripTokenFields(parsedMeta) as Record<
          string,
          unknown
        >;
      }
    }
  } catch {
    // Non-fatal
  }

  try {
    const rawFired = storage.getItem(NOTIFICATIONS_FIRED_STORAGE_KEY);
    if (rawFired) {
      const parsedFired = JSON.parse(rawFired) as unknown;
      if (isRecord(parsedFired)) {
        const cleanFired: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsedFired)) {
          if (typeof v === 'string') {
            cleanFired[k] = v;
          }
        }
        if (Object.keys(cleanFired).length > 0) {
          extras.notificationsFired = cleanFired;
        }
      }
    }
  } catch {
    // Non-fatal
  }

  return extras;
}

export function applyBackupExtrasToStorage(
  extras: BackupExtras | undefined,
  storage: Storage,
): void {
  try {
    if (extras?.googleClientId && isValidGoogleClientId(extras.googleClientId)) {
      storage.setItem(CLIENT_ID_STORAGE_KEY, extras.googleClientId.trim());
    } else if (extras && 'googleClientId' in extras) {
      storage.removeItem(CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // Non-fatal
  }

  try {
    if (extras?.googleCalendarMeta) {
      storage.setItem(
        SYNC_META_STORAGE_KEY,
        JSON.stringify(stripTokenFields(extras.googleCalendarMeta)),
      );
    }
  } catch {
    // Non-fatal
  }

  try {
    if (extras?.notificationsFired) {
      storage.setItem(
        NOTIFICATIONS_FIRED_STORAGE_KEY,
        JSON.stringify(extras.notificationsFired),
      );
    }
  } catch {
    // Non-fatal
  }
}

export function triggerBackupDownload(
  snapshot: AppSnapshot,
  storage?: Storage,
  now: Date = new Date(),
): string {
  const extras = storage ? readBackupExtrasFromStorage(storage) : undefined;
  const payload = createBackupPayload(snapshot, extras, now);
  const json = serializeBackup(payload);
  const filename = buildBackupFilename(now);

  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
