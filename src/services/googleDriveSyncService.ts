import type { AppSnapshot } from '../types';
import { validateAppSnapshot } from './localStorageRepository';

export const CLOUD_STATE_FILENAME = 'ready-for-tuesday-cloud-state-v1.json';
export const SNAPSHOT_META_STORAGE_KEY = 'ready_for_tuesday_snapshot_meta_v1';
const DEVICE_ID_STORAGE_KEY = 'ready_for_tuesday_device_id_v1';

const DRIVE_FILES_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API_BASE = 'https://www.googleapis.com/upload/drive/v3/files';

export interface CloudStateEnvelope {
  schemaVersion: 1;
  updatedAt: string;
  deviceId: string;
  snapshot: AppSnapshot;
}

export interface LocalSnapshotMeta {
  updatedAt: string | null;
}

export type CloudSyncAction = 'pull' | 'push' | 'noop';

export interface DriveErrorClassification {
  kind: 'needs_drive_api' | 'needs_scope' | 'error';
  message: string;
}

export type DriveResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: DriveErrorClassification['kind']; message: string };

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

function createDeviceId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateDeviceId(storage?: Storage): string {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) {
    return 'dev-ephemeral';
  }
  try {
    const existing = target.getItem(DEVICE_ID_STORAGE_KEY)?.trim();
    if (existing) {
      return existing;
    }
    const created = createDeviceId();
    target.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return createDeviceId();
  }
}

export function loadLocalSnapshotMeta(storage?: Storage): LocalSnapshotMeta {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) {
    return { updatedAt: null };
  }
  try {
    const raw = target.getItem(SNAPSHOT_META_STORAGE_KEY);
    if (!raw) {
      return { updatedAt: null };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      typeof (parsed as Record<string, unknown>).updatedAt === 'string'
    ) {
      const value = ((parsed as Record<string, unknown>).updatedAt as string).trim();
      return { updatedAt: value.length > 0 ? value : null };
    }
    return { updatedAt: null };
  } catch {
    return { updatedAt: null };
  }
}

export function saveLocalSnapshotMeta(
  updatedAt: string,
  storage?: Storage,
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) {
    return;
  }
  try {
    target.setItem(SNAPSHOT_META_STORAGE_KEY, JSON.stringify({ updatedAt }));
  } catch {
    // Non-fatal metadata storage failure
  }
}

export function clearLocalSnapshotMeta(storage?: Storage): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) {
    return;
  }
  try {
    target.removeItem(SNAPSHOT_META_STORAGE_KEY);
  } catch {
    // Non-fatal metadata cleanup failure
  }
}

/**
 * Returns true when the snapshot holds no user-created sprint, tasks, templates,
 * parking lot entries, night logs, custom bank items, or school plans.
 * Sample-only data is intentionally treated as empty so a fresh device never
 * overwrites real cloud data.
 */
export function isSnapshotEffectivelyEmpty(snapshot: AppSnapshot): boolean {
  const hasRealSprint = Boolean(
    snapshot.activeSprint && !snapshot.activeSprint.is_sample,
  );
  if (hasRealSprint) {
    return false;
  }
  if (snapshot.tasks.some((t) => !t.is_sample)) {
    return false;
  }
  if (snapshot.templates.some((tpl) => !tpl.is_sample)) {
    return false;
  }
  if (snapshot.parkingLot.some((item) => !item.is_sample)) {
    return false;
  }
  if (snapshot.nightLogs.some((log) => !log.is_sample)) {
    return false;
  }
  if (snapshot.externalEvents.some((ev) => ev.calendar_id === 'manual' && !ev.is_sample)) {
    return false;
  }
  if (
    snapshot.taskBank &&
    (snapshot.taskBank.customItems.length > 0 ||
      snapshot.taskBank.hiddenBuiltinIds.length > 0)
  ) {
    return false;
  }
  if (
    snapshot.schoolPlans &&
    Object.values(snapshot.schoolPlans).some((ids) => ids.length > 0)
  ) {
    return false;
  }
  return true;
}

/**
 * Removes Google Calendar cached events before uploading to Drive so the cloud
 * snapshot remains compact and never propagates stale device caches.
 */
export function stripTransientCalendarEvents(snapshot: AppSnapshot): AppSnapshot {
  return {
    ...snapshot,
    externalEvents: snapshot.externalEvents.filter(
      (ev) => ev.calendar_id === 'manual',
    ),
  };
}

/**
 * Merges a pulled remote snapshot's manual events with the local device's cached
 * Google Calendar events, and protects an actively running local focus session
 * from being wiped mid-session by a background pull.
 */
export function mergeLocalCalendarCache(
  remoteSnapshot: AppSnapshot,
  localSnapshot: AppSnapshot,
): AppSnapshot {
  const remoteManual = remoteSnapshot.externalEvents.filter(
    (ev) => ev.calendar_id === 'manual',
  );
  const localGoogleCache = localSnapshot.externalEvents.filter(
    (ev) => ev.calendar_id !== 'manual',
  );

  const localSession = localSnapshot.activeFocusSession;
  const shouldPreserveSession = Boolean(
    localSession &&
      localSession.outcome === null &&
      !localSession.paused_at &&
      !remoteSnapshot.activeFocusSession,
  );

  let tasks = remoteSnapshot.tasks;
  if (shouldPreserveSession && localSession) {
    const hasTaskRemotely = remoteSnapshot.tasks.some(
      (task) => task.id === localSession.task_id,
    );
    if (!hasTaskRemotely) {
      const localTask = localSnapshot.tasks.find(
        (task) => task.id === localSession.task_id,
      );
      if (localTask) {
        tasks = [...remoteSnapshot.tasks, localTask];
      }
    }
  }

  return {
    ...remoteSnapshot,
    tasks,
    activeFocusSession: shouldPreserveSession
      ? localSession
      : remoteSnapshot.activeFocusSession,
    externalEvents: [...remoteManual, ...localGoogleCache],
  };
}

/**
 * Pure conflict-resolution rule for bidirectional Drive appData sync.
 * Safety invariant: an empty/sample-only device ALWAYS pulls from a non-empty cloud copy.
 */
export function decideCloudSyncAction(params: {
  localSnapshot: AppSnapshot;
  localUpdatedAt: string | null;
  remoteEnvelope: CloudStateEnvelope | null;
}): CloudSyncAction {
  const localEmpty = isSnapshotEffectivelyEmpty(params.localSnapshot);

  if (!params.remoteEnvelope) {
    return localEmpty ? 'noop' : 'push';
  }

  const remoteEmpty = isSnapshotEffectivelyEmpty(params.remoteEnvelope.snapshot);

  if (localEmpty && !remoteEmpty) {
    return 'pull';
  }
  if (!localEmpty && remoteEmpty) {
    return 'push';
  }

  const localMs = params.localUpdatedAt ? Date.parse(params.localUpdatedAt) : NaN;
  const remoteMs = Date.parse(params.remoteEnvelope.updatedAt);

  if (Number.isNaN(remoteMs)) {
    return localEmpty ? 'noop' : 'push';
  }
  if (Number.isNaN(localMs)) {
    return 'pull';
  }
  if (remoteMs > localMs) {
    return 'pull';
  }
  if (localMs > remoteMs) {
    return 'push';
  }
  return 'noop';
}

export function validateCloudStateEnvelope(
  raw: unknown,
): CloudStateEnvelope | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (record.schemaVersion !== 1) {
    return null;
  }
  if (typeof record.updatedAt !== 'string' || Number.isNaN(Date.parse(record.updatedAt))) {
    return null;
  }
  if (typeof record.deviceId !== 'string') {
    return null;
  }
  const snapshot = validateAppSnapshot(record.snapshot);
  if (!snapshot) {
    return null;
  }
  return {
    schemaVersion: 1,
    updatedAt: record.updatedAt,
    deviceId: record.deviceId,
    snapshot,
  };
}

export function classifyDriveError(
  status: number,
  body: unknown,
): DriveErrorClassification {
  let reasons: string[] = [];
  let messageText = '';

  if (body && typeof body === 'object' && !Array.isArray(body)) {
    const err = (body as Record<string, unknown>).error;
    if (err && typeof err === 'object' && !Array.isArray(err)) {
      const errObj = err as Record<string, unknown>;
      if (typeof errObj.message === 'string') {
        messageText = errObj.message;
      }
      if (Array.isArray(errObj.errors)) {
        reasons = errObj.errors
          .map((item) =>
            item && typeof item === 'object' && typeof (item as Record<string, unknown>).reason === 'string'
              ? ((item as Record<string, unknown>).reason as string)
              : '',
          )
          .filter(Boolean);
      }
    }
  }

  const lowerMsg = messageText.toLowerCase();
  if (
    status === 403 &&
    (reasons.includes('accessNotConfigured') ||
      lowerMsg.includes('drive api has not been used') ||
      lowerMsg.includes('is disabled'))
  ) {
    return {
      kind: 'needs_drive_api',
      message: 'יש להפעיל את Google Drive API בפרויקט Google Cloud כדי לסנכרן בין מכשירים.',
    };
  }

  if (
    status === 401 ||
    (status === 403 &&
      (reasons.includes('insufficientPermissions') ||
        reasons.includes('insufficientScopes') ||
        lowerMsg.includes('insufficient authentication scopes') ||
        lowerMsg.includes('insufficient permission')))
  ) {
    return {
      kind: 'needs_scope',
      message: 'נדרש חיבור מחדש ל-Google כדי לאשר סנכרון נתונים פרטי בין מכשירים.',
    };
  }

  return {
    kind: 'error',
    message: messageText
      ? `שגיאה בסנכרון הענן: ${messageText}`
      : 'שגיאה בסנכרון הענן מול Google Drive. נסה שוב מאוחר יותר.',
  };
}

async function safeParseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function findCloudStateFileId(
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<DriveResult<string | null>> {
  const query = encodeURIComponent(
    `name='${CLOUD_STATE_FILENAME}' and trashed=false`,
  );
  const url = `${DRIVE_FILES_API_BASE}?spaces=appDataFolder&q=${query}&fields=files(id,modifiedTime)&pageSize=1`;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'אין חיבור לרשת לסנכרון הענן כרגע.',
    };
  }

  const parsed = await safeParseJson(response);
  if (!response.ok) {
    const classified = classifyDriveError(response.status, parsed);
    return { ok: false, kind: classified.kind, message: classified.message };
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const files = (parsed as Record<string, unknown>).files;
    if (Array.isArray(files) && files.length > 0) {
      const first = files[0];
      if (first && typeof first === 'object' && typeof (first as Record<string, unknown>).id === 'string') {
        return { ok: true, data: (first as Record<string, unknown>).id as string };
      }
    }
  }

  return { ok: true, data: null };
}

export async function downloadCloudState(
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<DriveResult<{ fileId: string | null; envelope: CloudStateEnvelope | null }>> {
  const findRes = await findCloudStateFileId(accessToken, fetchImpl);
  if (!findRes.ok) {
    return findRes;
  }
  const fileId = findRes.data;
  if (!fileId) {
    return { ok: true, data: { fileId: null, envelope: null } };
  }

  const url = `${DRIVE_FILES_API_BASE}/${encodeURIComponent(fileId)}?alt=media`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'שגיאת רשת בהורדת הנתונים מהענן.',
    };
  }

  const parsed = await safeParseJson(response);
  if (!response.ok) {
    const classified = classifyDriveError(response.status, parsed);
    return { ok: false, kind: classified.kind, message: classified.message };
  }

  const envelope = validateCloudStateEnvelope(parsed);
  if (!envelope) {
    return {
      ok: true,
      data: { fileId, envelope: null },
    };
  }

  return { ok: true, data: { fileId, envelope } };
}

const KEEPALIVE_MAX_BYTES = 60_000;

export async function uploadCloudState(
  accessToken: string,
  envelope: CloudStateEnvelope,
  existingFileId: string | null,
  fetchImpl: FetchLike = fetch,
  options?: { keepalive?: boolean },
): Promise<DriveResult<string>> {
  const payloadJson = JSON.stringify(envelope);

  let response: Response;
  try {
    if (existingFileId) {
      const url = `${DRIVE_UPLOAD_API_BASE}/${encodeURIComponent(existingFileId)}?uploadType=media`;
      const canKeepalive =
        Boolean(options?.keepalive) &&
        new TextEncoder().encode(payloadJson).byteLength <= KEEPALIVE_MAX_BYTES;
      response = await fetchImpl(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: payloadJson,
        ...(canKeepalive ? { keepalive: true } : {}),
      });
    } else {
      const boundary = `rft-sync-${Date.now()}`;
      const metadataJson = JSON.stringify({
        name: CLOUD_STATE_FILENAME,
        parents: ['appDataFolder'],
        mimeType: 'application/json',
      });
      const multipartBody = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        metadataJson,
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        payloadJson,
        `--${boundary}--`,
        '',
      ].join('\r\n');
      const canKeepalive =
        Boolean(options?.keepalive) &&
        new TextEncoder().encode(multipartBody).byteLength <= KEEPALIVE_MAX_BYTES;

      response = await fetchImpl(`${DRIVE_UPLOAD_API_BASE}?uploadType=multipart`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
        ...(canKeepalive ? { keepalive: true } : {}),
      });
    }
  } catch {
    return {
      ok: false,
      kind: 'error',
      message: 'שגיאת רשת בהעלאת הנתונים לענן.',
    };
  }

  const parsed = await safeParseJson(response);
  if (!response.ok) {
    const classified = classifyDriveError(response.status, parsed);
    return { ok: false, kind: classified.kind, message: classified.message };
  }

  if (
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    typeof (parsed as Record<string, unknown>).id === 'string'
  ) {
    return { ok: true, data: (parsed as Record<string, unknown>).id as string };
  }

  if (existingFileId) {
    return { ok: true, data: existingFileId };
  }

  return {
    ok: false,
    kind: 'error',
    message: 'העלאת הקובץ לענן לא החזירה מזהה תקין.',
  };
}
