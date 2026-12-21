import type {
  CalendarEvent,
  CalendarProvider,
  CalendarSyncState,
  NightGuardSettings,
  Task,
  WeekdayIndex,
  WeeklySprint,
} from '../types';
import { SPRINT_CALENDAR_NAME } from '../lib/constants';
import {
  addMinutesToIso,
  combineDateAndTimeIso,
  parseTimeToMinutes,
} from '../lib/dateUtils';
import { formatLocalDateIsoFromDate } from '../lib/nightGuardEngine';
import {
  buildSprintBlockDescription,
  buildWeekSummaryEventPayload,
} from '../lib/weekSummary';

const ICAL_WEEKDAYS: Record<WeekdayIndex, string> = {
  0: 'SU',
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
};

const GCAL_API_BASE = 'https://www.googleapis.com/calendar/v3';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
export const DRIVE_APPDATA_SCOPE =
  'https://www.googleapis.com/auth/drive.appdata';
export const GCAL_SCOPES =
  `https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly ${DRIVE_APPDATA_SCOPE}`;
export const SYNC_META_STORAGE_KEY = 'ready_for_tuesday_gcal_meta_v1';
export const TOKEN_STORAGE_KEY = 'ready_for_tuesday_gcal_token_v2';
export const LEGACY_TOKEN_SESSION_KEY = 'ready_for_tuesday_gcal_token_v1';
export const CLIENT_ID_STORAGE_KEY = 'ready_for_tuesday_gcal_client_id_v1';
export const REFRESH_BLOB_STORAGE_KEY = 'ready_for_tuesday_gcal_refresh_v1';
export const WEEK_SUMMARY_EVENTS_STORAGE_KEY =
  'ready_for_tuesday_week_summary_events_v1';
export const WEEKLY_REMINDER_EVENTS_STORAGE_KEY =
  'ready_for_tuesday_reminder_events_v1';

export type WeeklyReminderKey = 'motzash_planning' | 'monday_wrapup';

export interface WeeklyReminderEventIds {
  motzash_planning: string;
  monday_wrapup: string;
}

export const NO_REFRESH_TOKEN_WARNING =
  'החיבור פעיל לשעה בלבד. כדי שיישאר מחובר: בטל את ההרשאה של האפליקציה ב-myaccount.google.com/permissions ואז התחבר שוב';
export const AUTH_UNAVAILABLE_MESSAGE = 'הפונקציה לא זמינה, נסה שוב';

const MAX_CACHED_RANGES = 8;
const SILENT_REFRESH_TIMEOUT_MS = 5_000;
export const AUTH_EXCHANGE_TIMEOUT_MS = 10_000;
export const AUTH_REFRESH_TIMEOUT_MS = 8_000;
export const AUTH_FALLBACK_COOLDOWN_MS = 5 * 60_000;
export const PROACTIVE_RENEW_LEAD_MS = 5 * 60_000;
export const RENEW_WINDOW_MS = 10 * 60_000;
export const RENEW_THROTTLE_MS = 60_000;
const GOOGLE_CLIENT_ID_REGEX = /^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/;

export function isValidGoogleClientId(value: string): boolean {
  return GOOGLE_CLIENT_ID_REGEX.test(value.trim());
}

/**
 * Pure predicate deciding whether a proactive/resume silent token refresh should run.
 * Enforces a 1-minute throttle and triggers when <= 10 minutes remain or token is missing/expired.
 */
export function shouldRenewToken(
  nowMs: number,
  expiresAtMs: number | null,
  lastAttemptMs: number | null,
): boolean {
  if (
    lastAttemptMs !== null &&
    Number.isFinite(lastAttemptMs) &&
    nowMs >= lastAttemptMs &&
    nowMs - lastAttemptMs < RENEW_THROTTLE_MS
  ) {
    return false;
  }
  if (expiresAtMs === null || !Number.isFinite(expiresAtMs)) {
    return true;
  }
  return expiresAtMs - nowMs <= RENEW_WINDOW_MS;
}

export interface GoogleCalendarSummary {
  id: string;
  summary: string;
  primary: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

export interface CachedRangeEntry {
  fetched_at: string;
  events: CalendarEvent[];
}

export interface CachedEventsResult {
  events: CalendarEvent[];
  fetchedAt: string | null;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    login_hint?: string;
  }) => void;
}

interface GisCodeResponse {
  code?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GisCodeClient {
  requestCode: () => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    login_hint?: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisTokenClient;
  initCodeClient?: (config: {
    client_id: string;
    scope: string;
    ux_mode: 'popup';
    login_hint?: string;
    select_account?: boolean;
    callback: (response: GisCodeResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisCodeClient;
  revoke: (token: string, done?: () => void) => void;
}

interface AuthExchangeResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  has_refresh?: boolean;
  refresh_blob?: string;
}

interface AuthRefreshResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  refresh_blob?: string;
}

type AuthHttpResult<T> =
  | { ok: true; data: T }
  | { ok: false; kind: 'unavailable' }
  | {
      ok: false;
      kind: 'client_error';
      status: number;
      errorCode: string | null;
    };

interface GoogleGlobal {
  accounts?: {
    oauth2?: GoogleAccountsOAuth2;
  };
}

interface StoredToken {
  accessToken: string;
  expiresAtMs: number;
}

interface SyncMetadata {
  has_connected_before: boolean;
  last_synced_at: string | null;
  write_calendar_id: string | null;
  account_email: string | null;
  granted_scopes?: string | null;
  sync_tokens: Record<string, string>;
  cached_events_by_calendar: Record<string, CalendarEvent[]>;
  cached_ranges: Record<string, CachedRangeEntry>;
}

interface GoogleCalendarListItem {
  id: string;
  summary?: string;
  primary?: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

interface GoogleCalendarListResponse {
  items?: GoogleCalendarListItem[];
}

interface GoogleEventDateTime {
  dateTime?: string;
  date?: string;
  timeZone?: string;
}

interface GoogleEventItem {
  id: string;
  status?: string;
  summary?: string;
  transparency?: 'opaque' | 'transparent';
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
  extendedProperties?: {
    private?: Record<string, string>;
  };
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
}

interface GoogleEventsListResponse {
  items?: GoogleEventItem[];
  nextPageToken?: string;
  nextSyncToken?: string;
}

interface GoogleApiErrorResponse {
  error?: {
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

declare global {
  interface Window {
    google?: GoogleGlobal;
  }
}

class GoogleApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getEnvGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
}

function getEnvCalendarAuthUrl(): string {
  return ((import.meta.env.VITE_CALENDAR_AUTH_URL as string | undefined) ?? '')
    .trim()
    .replace(/\/+$/, '');
}

function loadRefreshBlob(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = (
      window.localStorage.getItem(REFRESH_BLOB_STORAGE_KEY) ?? ''
    ).trim();
    return raw.length > 0 ? raw : null;
  } catch {
    return null;
  }
}

function persistRefreshBlob(blob: string | null): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    if (!blob || !blob.trim()) {
      window.localStorage.removeItem(REFRESH_BLOB_STORAGE_KEY);
    } else {
      window.localStorage.setItem(REFRESH_BLOB_STORAGE_KEY, blob.trim());
    }
  } catch {
    // Non-fatal localStorage failure
  }
}

function loadCustomClientId(): string {
  if (typeof window === 'undefined' || !window.localStorage) {
    return '';
  }
  try {
    return (window.localStorage.getItem(CLIENT_ID_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem';
  } catch {
    return 'Asia/Jerusalem';
  }
}

function toRfc3339(dateTimeStr: string): string {
  const parsed = new Date(dateTimeStr);
  if (Number.isNaN(parsed.getTime())) {
    return dateTimeStr;
  }
  return parsed.toISOString();
}

function buildRangeCacheKey(
  rangeStartIso: string,
  rangeEndIso: string,
  calendarIds: string[],
): string {
  const startDay = rangeStartIso.slice(0, 10);
  const endDay = rangeEndIso.slice(0, 10);
  const sortedIds = Array.from(new Set(calendarIds)).sort().join(',');
  return `${startDay}..${endDay}|${sortedIds}`;
}

function createEmptySyncMetadata(): SyncMetadata {
  return {
    has_connected_before: false,
    last_synced_at: null,
    write_calendar_id: null,
    account_email: null,
    granted_scopes: null,
    sync_tokens: {},
    cached_events_by_calendar: {},
    cached_ranges: {},
  };
}

function loadSyncMetadata(): SyncMetadata {
  const empty = createEmptySyncMetadata();
  if (typeof window === 'undefined' || !window.localStorage) {
    return empty;
  }
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) {
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<SyncMetadata>;
    const lastSyncedAt =
      typeof parsed.last_synced_at === 'string' ? parsed.last_synced_at : null;
    const cachedEvents =
      parsed.cached_events_by_calendar &&
      typeof parsed.cached_events_by_calendar === 'object'
        ? parsed.cached_events_by_calendar
        : {};
    const cachedRanges: Record<string, CachedRangeEntry> = {};
    if (parsed.cached_ranges && typeof parsed.cached_ranges === 'object') {
      for (const [key, entry] of Object.entries(parsed.cached_ranges)) {
        if (
          entry &&
          typeof entry === 'object' &&
          typeof entry.fetched_at === 'string' &&
          Array.isArray(entry.events)
        ) {
          cachedRanges[key] = {
            fetched_at: entry.fetched_at,
            events: entry.events,
          };
        }
      }
    }
    const hasConnectedBefore =
      typeof parsed.has_connected_before === 'boolean'
        ? parsed.has_connected_before
        : Boolean(
            lastSyncedAt ||
              Object.keys(cachedRanges).length > 0 ||
              Object.values(cachedEvents).some(
                (list) => Array.isArray(list) && list.length > 0,
              ),
          );

    const accountEmail =
      typeof parsed.account_email === 'string' &&
      parsed.account_email.trim().includes('@')
        ? parsed.account_email.trim()
        : null;

    const grantedScopes =
      typeof parsed.granted_scopes === 'string' &&
      parsed.granted_scopes.trim().length > 0
        ? parsed.granted_scopes.trim()
        : null;

    return {
      has_connected_before: hasConnectedBefore,
      last_synced_at: lastSyncedAt,
      write_calendar_id:
        typeof parsed.write_calendar_id === 'string'
          ? parsed.write_calendar_id
          : null,
      account_email: accountEmail,
      granted_scopes: grantedScopes,
      sync_tokens:
        parsed.sync_tokens && typeof parsed.sync_tokens === 'object'
          ? parsed.sync_tokens
          : {},
      cached_events_by_calendar: cachedEvents,
      cached_ranges: cachedRanges,
    };
  } catch {
    return empty;
  }
}

function saveSyncMetadata(meta: SyncMetadata): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Non-fatal metadata storage failure
  }
}

function parseValidStoredToken(raw: string | null): StoredToken | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<StoredToken>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.expiresAtMs === 'number' &&
      Number.isFinite(parsed.expiresAtMs) &&
      parsed.expiresAtMs > Date.now() + 30_000
    ) {
      return {
        accessToken: parsed.accessToken,
        expiresAtMs: parsed.expiresAtMs,
      };
    }
  } catch {
    // Malformed JSON
  }
  return null;
}

function loadStoredToken(): StoredToken | null {
  if (typeof window === 'undefined') {
    return null;
  }

  if (window.localStorage) {
    try {
      const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (raw !== null) {
        const valid = parseValidStoredToken(raw);
        if (valid) {
          return valid;
        }
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Non-fatal localStorage read failure
    }
  }

  // One-time migration from legacy sessionStorage token
  if (window.sessionStorage) {
    try {
      const legacyRaw = window.sessionStorage.getItem(LEGACY_TOKEN_SESSION_KEY);
      if (legacyRaw !== null) {
        window.sessionStorage.removeItem(LEGACY_TOKEN_SESSION_KEY);
        const valid = parseValidStoredToken(legacyRaw);
        if (valid) {
          persistStoredToken(valid);
          return valid;
        }
      }
    } catch {
      // Non-fatal sessionStorage migration failure
    }
  }

  return null;
}

function persistStoredToken(token: StoredToken | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (window.localStorage) {
    try {
      if (!token) {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      } else {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(token));
      }
    } catch {
      // Non-fatal localStorage failure
    }
  }
  if (!token && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(LEGACY_TOKEN_SESSION_KEY);
    } catch {
      // Non-fatal sessionStorage cleanup failure
    }
  }
}

function loadWeekSummaryEventMap(): Record<string, string> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(WEEK_SUMMARY_EVENTS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const result: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val === 'string' && val.trim().length > 0) {
        result[key] = val.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

function saveWeekSummaryEventId(sprintId: string, eventId: string): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const current = loadWeekSummaryEventMap();
    current[sprintId] = eventId;
    window.localStorage.setItem(
      WEEK_SUMMARY_EVENTS_STORAGE_KEY,
      JSON.stringify(current),
    );
  } catch {
    // Non-fatal localStorage failure
  }
}

function loadWeeklyReminderEventMap(): Partial<Record<WeeklyReminderKey, string>> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(WEEKLY_REMINDER_EVENTS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const result: Partial<Record<WeeklyReminderKey, string>> = {};
    for (const key of ['motzash_planning', 'monday_wrapup'] as const) {
      const val = record[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        result[key] = val.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

function saveWeeklyReminderEventMap(
  map: Partial<Record<WeeklyReminderKey, string>>,
): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    if (Object.keys(map).length === 0) {
      window.localStorage.removeItem(WEEKLY_REMINDER_EVENTS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        WEEKLY_REMINDER_EVENTS_STORAGE_KEY,
        JSON.stringify(map),
      );
    }
  } catch {
    // Non-fatal localStorage failure
  }
}

const WEEKLY_REMINDER_SPECS: Record<
  WeeklyReminderKey,
  {
    summary: string;
    description: string;
    weekday: WeekdayIndex;
    byDay: 'SA' | 'MO';
    hour: number;
    minute: number;
    durationMinutes: number;
  }
> = {
  motzash_planning: {
    summary: 'תכנון שבועי – מוכן לשלישי',
    description: 'פתח את האפליקציה → תכנון מוצ"ש',
    weekday: 6,
    byDay: 'SA',
    hour: 20,
    minute: 0,
    durationMinutes: 15,
  },
  monday_wrapup: {
    summary: 'סיכום ספרינט – מוכן לשלישי',
    description: 'סגירת הספרינט בטקס סיכום יום שני',
    weekday: 1,
    byDay: 'MO',
    hour: 20,
    minute: 0,
    durationMinutes: 15,
  },
};

function buildWeeklyReminderPayload(
  key: WeeklyReminderKey,
  timeZone: string,
  now: Date,
) {
  const spec = WEEKLY_REMINDER_SPECS[key];
  const deltaDays = (spec.weekday - now.getDay() + 7) % 7;
  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + deltaDays,
    spec.hour,
    spec.minute,
    0,
    0,
  );
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 7);
  }
  const dateIso = formatLocalDateIsoFromDate(candidate);
  const hhmm = `${String(spec.hour).padStart(2, '0')}:${String(spec.minute).padStart(2, '0')}`;
  const startLocalIso = combineDateAndTimeIso(dateIso, hhmm);
  const endLocalIso = addMinutesToIso(startLocalIso, spec.durationMinutes);

  return {
    summary: spec.summary,
    description: spec.description,
    start: {
      dateTime: toRfc3339(startLocalIso),
      timeZone,
    },
    end: {
      dateTime: toRfc3339(endLocalIso),
      timeZone,
    },
    recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${spec.byDay}`],
    transparency: 'transparent',
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: 0 }],
    },
    extendedProperties: {
      private: {
        rft_kind: 'reminder',
        rft_reminder: key,
      },
    },
  };
}

function pruneCachedRanges(
  ranges: Record<string, CachedRangeEntry>,
): Record<string, CachedRangeEntry> {
  const entries = Object.entries(ranges);
  if (entries.length <= MAX_CACHED_RANGES) {
    return ranges;
  }
  entries.sort((a, b) => b[1].fetched_at.localeCompare(a[1].fetched_at));
  return Object.fromEntries(entries.slice(0, MAX_CACHED_RANGES));
}

export class GoogleCalendarService implements CalendarProvider {
  private token: StoredToken | null = loadStoredToken();
  private refreshBlob: string | null = loadRefreshBlob();
  private meta: SyncMetadata = loadSyncMetadata();
  private gisLoadPromise: Promise<void> | null = null;
  private silentRefreshPromise: Promise<boolean> | null = null;
  private weekSummarySyncQueue = new Map<string, Promise<unknown>>();
  private proactiveRenewTimerId: ReturnType<typeof setTimeout> | null = null;
  private lastRenewAttemptMs: number | null = null;
  private authFallbackUntilMs: number | null = null;
  private connectNotice: string | null = null;
  private syncStateListeners = new Set<(state: CalendarSyncState) => void>();
  private syncState: CalendarSyncState;

  constructor() {
    this.syncState = this.computeInitialSyncState();
  }

  private setSyncState(next: CalendarSyncState): void {
    this.syncState = next;
    const snapshot = { ...next };
    for (const listener of this.syncStateListeners) {
      try {
        listener(snapshot);
      } catch {
        // Non-fatal listener error
      }
    }
  }

  subscribeSyncState(listener: (state: CalendarSyncState) => void): () => void {
    this.syncStateListeners.add(listener);
    return () => {
      this.syncStateListeners.delete(listener);
    };
  }

  private computeInitialSyncState(): CalendarSyncState {
    if (this.token && this.token.expiresAtMs > Date.now() + 10_000) {
      return {
        status: 'synced',
        last_synced_at: this.meta.last_synced_at,
        sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
        error_message: this.connectNotice,
        is_using_cache: false,
      };
    }
    if (this.wasPreviouslyConnected() && this.isConfigured()) {
      // Never show needs_reconnect on cold start before a silent refresh has actually failed.
      return {
        status: 'synced',
        last_synced_at: this.meta.last_synced_at,
        sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
        error_message: null,
        is_using_cache: this.hasCachedEvents(),
      };
    }
    return {
      status: 'disconnected',
      last_synced_at: this.meta.last_synced_at,
      sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
      error_message: null,
      is_using_cache: false,
    };
  }

  reloadFromStorage(): void {
    this.clearProactiveRenewal();
    this.token = loadStoredToken();
    this.refreshBlob = loadRefreshBlob();
    this.meta = loadSyncMetadata();
    this.connectNotice = null;
    this.setSyncState(this.computeInitialSyncState());
    if (this.token && this.isConfigured()) {
      this.scheduleProactiveRenewal();
    }
  }

  getClientId(): string {
    return loadCustomClientId() || getEnvGoogleClientId();
  }

  getCalendarAuthUrl(): string {
    return getEnvCalendarAuthUrl();
  }

  private getRefreshBlob(): string | null {
    if (this.refreshBlob) {
      return this.refreshBlob;
    }
    const fromStorage = loadRefreshBlob();
    if (fromStorage) {
      this.refreshBlob = fromStorage;
    }
    return this.refreshBlob;
  }

  private canUseServerRefresh(): boolean {
    return Boolean(this.getCalendarAuthUrl() && this.getRefreshBlob());
  }

  private isAuthFallbackActive(nowMs: number = Date.now()): boolean {
    if (this.authFallbackUntilMs === null) {
      return false;
    }
    if (nowMs >= this.authFallbackUntilMs) {
      this.authFallbackUntilMs = null;
      return false;
    }
    return true;
  }

  getClientIdSource(): 'custom' | 'env' | 'none' {
    if (loadCustomClientId()) {
      return 'custom';
    }
    if (getEnvGoogleClientId()) {
      return 'env';
    }
    return 'none';
  }

  setCustomClientId(rawClientId: string): void {
    const trimmed = rawClientId.trim();
    if (!trimmed) {
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
        } catch {
          // Non-fatal storage cleanup
        }
      }
      this.setSyncState({
        ...this.syncState,
        status: this.isConnected() ? 'synced' : 'disconnected',
        error_message: null,
      });
      return;
    }

    if (!isValidGoogleClientId(trimmed)) {
      throw new Error(
        'מזהה הלקוח אינו תקין — עליו להסתיים ב-apps.googleusercontent.com.',
      );
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, trimmed);
    }
    this.preloadGisScript();
    this.setSyncState({
      ...this.syncState,
      status:
        this.syncState.status === 'needs_reconnect'
          ? 'needs_reconnect'
          : this.isConnected() || this.wasPreviouslyConnected()
            ? 'synced'
            : 'disconnected',
      is_using_cache:
        !this.isConnected() && this.wasPreviouslyConnected()
          ? this.hasCachedEvents()
          : false,
      error_message: null,
    });
  }

  isConfigured(): boolean {
    return this.getClientId().length > 0;
  }

  wasPreviouslyConnected(): boolean {
    return Boolean(
      this.meta.has_connected_before ||
        this.meta.last_synced_at ||
        this.getRefreshBlob(),
    );
  }

  hasCachedEvents(): boolean {
    if (Object.values(this.meta.cached_ranges).some((r) => r.events.length > 0)) {
      return true;
    }
    return Object.values(this.meta.cached_events_by_calendar).some(
      (list) => Array.isArray(list) && list.length > 0,
    );
  }

  getCachedEvents(
    rangeStartIso?: string,
    rangeEndIso?: string,
    calendarIds?: string[],
  ): CachedEventsResult {
    const targetIds = this.resolveReadCalendarIds(calendarIds);

    if (rangeStartIso && rangeEndIso) {
      const rangeKey = buildRangeCacheKey(rangeStartIso, rangeEndIso, targetIds);
      const exact = this.meta.cached_ranges[rangeKey];
      if (exact) {
        return {
          events: [...exact.events],
          fetchedAt: exact.fetched_at,
        };
      }

      const rangeStartMs = new Date(rangeStartIso).getTime();
      const rangeEndMs = new Date(rangeEndIso).getTime();
      const seen = new Set<string>();
      const collected: CalendarEvent[] = [];

      const calendarPool =
        calendarIds && calendarIds.length > 0
          ? targetIds
          : Object.keys(this.meta.cached_events_by_calendar);

      for (const calId of calendarPool) {
        const calEvents = this.meta.cached_events_by_calendar[calId] ?? [];
        for (const ev of calEvents) {
          if (seen.has(ev.id)) continue;
          const evStart = new Date(ev.start).getTime();
          const evEnd = new Date(ev.end).getTime();
          if (
            !Number.isNaN(rangeStartMs) &&
            !Number.isNaN(rangeEndMs) &&
            (evEnd <= rangeStartMs || evStart >= rangeEndMs)
          ) {
            continue;
          }
          seen.add(ev.id);
          collected.push(ev);
        }
      }

      return {
        events: collected,
        fetchedAt: this.meta.last_synced_at,
      };
    }

    const seen = new Set<string>();
    const allEvents: CalendarEvent[] = [];
    for (const calEvents of Object.values(this.meta.cached_events_by_calendar)) {
      if (!Array.isArray(calEvents)) continue;
      for (const ev of calEvents) {
        if (seen.has(ev.id)) continue;
        seen.add(ev.id);
        allEvents.push(ev);
      }
    }
    if (allEvents.length === 0) {
      const latestRange = Object.values(this.meta.cached_ranges).sort((a, b) =>
        b.fetched_at.localeCompare(a.fetched_at),
      )[0];
      if (latestRange) {
        return {
          events: [...latestRange.events],
          fetchedAt: latestRange.fetched_at,
        };
      }
    }

    return {
      events: allEvents,
      fetchedAt: this.meta.last_synced_at,
    };
  }

  preloadGisScript(): void {
    if (!this.isConfigured() || isBrowserOffline()) {
      return;
    }
    if (typeof window === 'undefined' || window.google?.accounts?.oauth2) {
      return;
    }
    void this.loadGisScript().catch(() => {
      // Non-fatal background preload failure
    });
  }

  isConnected(): boolean {
    if (!this.token) {
      return false;
    }
    if (this.token.expiresAtMs <= Date.now() + 10_000) {
      this.token = null;
      persistStoredToken(null);
      this.clearProactiveRenewal();
      if (!this.wasPreviouslyConnected()) {
        this.setSyncState({
          ...this.syncState,
          status: 'disconnected',
          is_using_cache: false,
        });
      } else if (this.syncState.status === 'synced') {
        this.setSyncState({
          ...this.syncState,
          is_using_cache: this.hasCachedEvents(),
        });
      }
      return false;
    }
    return true;
  }

  getSyncState(): CalendarSyncState {
    if (!this.isConnected() && this.syncState.status === 'synced') {
      if (!this.wasPreviouslyConnected()) {
        return {
          ...this.syncState,
          status: 'disconnected',
          is_using_cache: false,
        };
      }
      return {
        ...this.syncState,
        is_using_cache: this.hasCachedEvents(),
      };
    }
    return { ...this.syncState };
  }

  getWriteCalendarId(): string | null {
    return this.meta.write_calendar_id;
  }

  getAccountEmail(): string | null {
    return this.meta.account_email;
  }

  hasDriveAppDataScope(): boolean | null {
    const scopes = this.meta.granted_scopes?.trim();
    if (!scopes) {
      return null;
    }
    return scopes.split(/\s+/).includes(DRIVE_APPDATA_SCOPE);
  }

  async getValidAccessToken(): Promise<string | null> {
    if (this.token && this.token.expiresAtMs > Date.now() + 10_000) {
      return this.token.accessToken;
    }
    if (this.wasPreviouslyConnected() && this.isConfigured()) {
      const refreshed = await this.trySilentRefresh();
      if (refreshed && this.token && this.token.expiresAtMs > Date.now() + 10_000) {
        return this.token.accessToken;
      }
    }
    return null;
  }

  getTokenExpiresAtMs(): number | null {
    return this.token ? this.token.expiresAtMs : null;
  }

  getLastRenewAttemptMs(): number | null {
    return this.lastRenewAttemptMs;
  }

  clearProactiveRenewal(): void {
    if (this.proactiveRenewTimerId !== null) {
      clearTimeout(this.proactiveRenewTimerId);
      this.proactiveRenewTimerId = null;
    }
  }

  scheduleProactiveRenewal(): void {
    this.clearProactiveRenewal();
    if (!this.token || !this.isConfigured() || typeof setTimeout !== 'function') {
      return;
    }
    const delayMs = this.token.expiresAtMs - PROACTIVE_RENEW_LEAD_MS - Date.now();
    if (delayMs <= 0) {
      return;
    }
    this.proactiveRenewTimerId = setTimeout(() => {
      this.proactiveRenewTimerId = null;
      if (
        !this.canUseServerRefresh() &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      void this.renewTokenIfNeeded();
    }, delayMs);
  }

  async renewTokenIfNeeded(nowMs: number = Date.now()): Promise<boolean> {
    if (!this.wasPreviouslyConnected() || !this.isConfigured() || isBrowserOffline()) {
      return false;
    }
    if (
      !this.canUseServerRefresh() &&
      typeof document !== 'undefined' &&
      document.visibilityState === 'hidden'
    ) {
      return false;
    }
    const expiresAtMs = this.token ? this.token.expiresAtMs : null;
    if (!shouldRenewToken(nowMs, expiresAtMs, this.lastRenewAttemptMs)) {
      return false;
    }
    return this.trySilentRefresh(SILENT_REFRESH_TIMEOUT_MS, { force: true });
  }

  /**
   * Attempts a silent OAuth token refresh without user interaction.
   * When VITE_CALENDAR_AUTH_URL and a stored refresh_blob exist, refreshes via POST /api/refresh first,
   * falling back to GIS token flow (`prompt: ''`) only on transient errors (network/timeout/5xx/502).
   * Returns `true` if a fresh token was obtained, otherwise sets `needs_reconnect`
   * (when previously connected and online) and returns `false` without throwing.
   */
  async trySilentRefresh(
    timeoutMs: number = SILENT_REFRESH_TIMEOUT_MS,
    options?: { force?: boolean },
  ): Promise<boolean> {
    const force = Boolean(options?.force);
    if (!force && this.isConnected()) {
      return true;
    }
    const clientId = this.getClientId();
    const authBaseUrl = this.getCalendarAuthUrl();
    const storedBlob = this.getRefreshBlob();
    const canUseServerRefresh = Boolean(authBaseUrl && storedBlob);

    if (!clientId && !canUseServerRefresh) {
      return false;
    }
    if (isBrowserOffline()) {
      if (
        this.wasPreviouslyConnected() &&
        this.syncState.status !== 'needs_reconnect'
      ) {
        this.setSyncState({
          ...this.syncState,
          status: 'synced',
          is_using_cache: this.hasCachedEvents(),
        });
      }
      return false;
    }

    if (this.silentRefreshPromise) {
      return this.silentRefreshPromise;
    }

    this.lastRenewAttemptMs = Date.now();

    this.silentRefreshPromise = (async (): Promise<boolean> => {
      try {
        if (canUseServerRefresh && storedBlob) {
          const serverResult = await this.postAuthJson<AuthRefreshResponse>(
            `${authBaseUrl}/api/refresh`,
            { refresh_blob: storedBlob },
            AUTH_REFRESH_TIMEOUT_MS,
          );

          if (serverResult.ok) {
            const accessToken =
              typeof serverResult.data.access_token === 'string' &&
              serverResult.data.access_token.length > 0
                ? serverResult.data.access_token
                : null;
            const expiresIn =
              typeof serverResult.data.expires_in === 'number' &&
              Number.isFinite(serverResult.data.expires_in) &&
              serverResult.data.expires_in > 0
                ? serverResult.data.expires_in
                : null;

            if (accessToken && expiresIn !== null) {
              this.token = {
                accessToken,
                expiresAtMs: Date.now() + expiresIn * 1000,
              };
              persistStoredToken(this.token);

              if (
                typeof serverResult.data.refresh_blob === 'string' &&
                serverResult.data.refresh_blob.trim().length > 0
              ) {
                this.refreshBlob = serverResult.data.refresh_blob.trim();
                persistRefreshBlob(this.refreshBlob);
              }

              this.meta.has_connected_before = true;
              if (
                typeof serverResult.data.scope === 'string' &&
                serverResult.data.scope.trim().length > 0
              ) {
                this.meta.granted_scopes = serverResult.data.scope.trim();
              }
              saveSyncMetadata(this.meta);
              this.authFallbackUntilMs = null;
              this.connectNotice = null;
              this.scheduleProactiveRenewal();

              this.setSyncState({
                status: 'synced',
                last_synced_at: this.meta.last_synced_at,
                sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
                error_message: null,
                is_using_cache: false,
              });
              return true;
            }
          } else if (
            serverResult.kind === 'client_error' &&
            serverResult.status === 400 &&
            (serverResult.errorCode === 'invalid_grant' ||
              serverResult.errorCode === 'invalid_blob')
          ) {
            this.refreshBlob = null;
            persistRefreshBlob(null);
            if (!this.token || this.token.expiresAtMs <= Date.now() + 10_000) {
              this.token = null;
              persistStoredToken(null);
              this.clearProactiveRenewal();
            }
            this.markNeedsReconnect();
            return false;
          }
          // Network error / timeout / 5xx / 502: preserve refresh_blob and fall back to GIS token flow.
        }

        if (!clientId) {
          if (this.wasPreviouslyConnected()) {
            this.markNeedsReconnect();
          }
          return false;
        }

        if (!window.google?.accounts?.oauth2) {
          await this.loadGisScript();
        }
        const oauth2 = window.google?.accounts?.oauth2;
        if (!oauth2) {
          if (this.wasPreviouslyConnected()) {
            this.markNeedsReconnect();
          }
          return false;
        }

        const loginHint = this.meta.account_email ?? undefined;

        const result = await new Promise<{
          accessToken: string;
          expiresIn: number;
          scope?: string;
        } | null>((resolve) => {
          let settled = false;
          const finish = (
            val: { accessToken: string; expiresIn: number; scope?: string } | null,
          ) => {
            if (settled) return;
            settled = true;
            if (timerId !== null) {
              clearTimeout(timerId);
            }
            resolve(val);
          };

          const timerId =
            timeoutMs > 0
              ? setTimeout(() => finish(null), timeoutMs)
              : null;

          try {
            const tokenClient = oauth2.initTokenClient({
              client_id: clientId,
              scope: GCAL_SCOPES,
              ...(loginHint ? { login_hint: loginHint } : {}),
              callback: (response) => {
                if (response.error || !response.access_token) {
                  finish(null);
                  return;
                }
                finish({
                  accessToken: response.access_token,
                  expiresIn: response.expires_in ?? 3600,
                  ...(typeof response.scope === 'string' && response.scope.trim()
                    ? { scope: response.scope.trim() }
                    : {}),
                });
              },
              error_callback: () => {
                finish(null);
              },
            });
            tokenClient.requestAccessToken({
              prompt: '',
              ...(loginHint ? { login_hint: loginHint } : {}),
            });
          } catch {
            finish(null);
          }
        });

        if (!result) {
          if (!this.token || this.token.expiresAtMs <= Date.now() + 10_000) {
            this.token = null;
            persistStoredToken(null);
            this.clearProactiveRenewal();
          }
          if (this.wasPreviouslyConnected()) {
            this.markNeedsReconnect();
          }
          return false;
        }

        this.token = {
          accessToken: result.accessToken,
          expiresAtMs: Date.now() + result.expiresIn * 1000,
        };
        persistStoredToken(this.token);
        this.meta.has_connected_before = true;
        if (result.scope) {
          this.meta.granted_scopes = result.scope;
        }
        saveSyncMetadata(this.meta);
        this.scheduleProactiveRenewal();

        this.setSyncState({
          status: 'synced',
          last_synced_at: this.meta.last_synced_at,
          sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
          error_message: this.connectNotice,
          is_using_cache: false,
        });
        return true;
      } catch {
        if (this.wasPreviouslyConnected()) {
          this.markNeedsReconnect();
        }
        return false;
      } finally {
        this.silentRefreshPromise = null;
      }
    })();

    return this.silentRefreshPromise;
  }

  private mapGisPopupError(err: GisErrorResponse): Error {
    if (err.type === 'popup_failed_to_open') {
      return new Error(
        'הדפדפן חסם את חלון ההתחברות של Google. יש לאפשר חלונות קופצים לאתר זה ולנסות שוב.',
      );
    }
    if (err.type === 'popup_closed') {
      return new Error('חלון ההתחברות של Google נסגר לפני השלמת האישור.');
    }
    return new Error(
      'התחברות Google נכשלה. ודא שכתובת האתר מוגדרת תחת Authorized JavaScript origins ב-Google Cloud.',
    );
  }

  private async postAuthJson<T>(
    url: string,
    payload: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<AuthHttpResult<T>> {
    if (typeof fetch !== 'function') {
      return { ok: false, kind: 'unavailable' };
    }
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    if (controller && timeoutMs > 0) {
      timerId = setTimeout(() => {
        controller.abort();
      }, timeoutMs);
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        credentials: 'omit',
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (response.status >= 500) {
        return { ok: false, kind: 'unavailable' };
      }

      let parsed: unknown = null;
      try {
        parsed = await response.json();
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        const errorCode =
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof (parsed as Record<string, unknown>).error === 'string'
            ? ((parsed as Record<string, unknown>).error as string)
            : null;
        return {
          ok: false,
          kind: 'client_error',
          status: response.status,
          errorCode,
        };
      }

      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, kind: 'unavailable' };
      }

      return { ok: true, data: parsed as T };
    } catch {
      return { ok: false, kind: 'unavailable' };
    } finally {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    }
  }

  /**
   * Interactive connect / reconnect. When GIS is already loaded (preloaded on init),
   * `requestCode` or `requestAccessToken` runs synchronously inside the user's click gesture
   * so popups are never blocked.
   */
  async connect(options?: { prompt?: '' | 'consent' }): Promise<CalendarSyncState> {
    const clientId = this.getClientId();
    if (!clientId) {
      this.setSyncState({
        status: 'disconnected',
        last_synced_at: this.meta.last_synced_at,
        sync_token: null,
        error_message:
          'חיבור Google Calendar טרם הוגדר. יש להזין מזהה לקוח (Client ID) במסך ההגדרות.',
        is_using_cache: false,
      });
      throw new Error(
        'חיבור Google Calendar טרם הוגדר. יש להזין מזהה לקוח (Client ID) במסך ההגדרות.',
      );
    }

    if (isBrowserOffline()) {
      throw new Error(
        'אין חיבור לרשת כרגע. ניתן להתחבר ליומן כשהחיבור לאינטרנט יחזור.',
      );
    }

    if (!window.google?.accounts?.oauth2) {
      await this.loadGisScript();
    }
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      throw new Error('לא ניתן היה לטעון את רכיב ההזדהות של Google.');
    }

    const authBaseUrl = this.getCalendarAuthUrl();
    if (
      authBaseUrl &&
      typeof oauth2.initCodeClient === 'function' &&
      !this.isAuthFallbackActive()
    ) {
      return this.connectWithAuthCode(oauth2, clientId, authBaseUrl);
    }

    return this.connectWithTokenClient(oauth2, clientId, options);
  }

  private async connectWithAuthCode(
    oauth2: GoogleAccountsOAuth2,
    clientId: string,
    authBaseUrl: string,
  ): Promise<CalendarSyncState> {
    const loginHint = this.meta.account_email ?? undefined;

    const code = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const settleResolve = (val: string) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      const settleReject = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const codeClient = oauth2.initCodeClient!({
        client_id: clientId,
        scope: GCAL_SCOPES,
        ux_mode: 'popup',
        ...(loginHint ? { login_hint: loginHint } : {}),
        callback: (response) => {
          if (response.error || !response.code) {
            if (this.wasPreviouslyConnected()) {
              this.markNeedsReconnect();
            }
            settleReject(
              new Error('ההתחברות ל-Google Calendar בוטלה או נדחתה.'),
            );
            return;
          }
          settleResolve(response.code);
        },
        error_callback: (err) => {
          if (this.wasPreviouslyConnected()) {
            this.markNeedsReconnect();
          }
          settleReject(this.mapGisPopupError(err));
        },
      });
      codeClient.requestCode();
    });

    const exchangeResult = await this.postAuthJson<AuthExchangeResponse>(
      `${authBaseUrl}/api/exchange`,
      { code },
      AUTH_EXCHANGE_TIMEOUT_MS,
    );

    if (!exchangeResult.ok) {
      if (exchangeResult.kind === 'unavailable') {
        this.authFallbackUntilMs = Date.now() + AUTH_FALLBACK_COOLDOWN_MS;
        this.setSyncState({
          status: this.wasPreviouslyConnected()
            ? 'needs_reconnect'
            : 'disconnected',
          last_synced_at: this.meta.last_synced_at,
          sync_token: null,
          error_message: AUTH_UNAVAILABLE_MESSAGE,
          is_using_cache: this.wasPreviouslyConnected()
            ? this.hasCachedEvents() || Boolean(this.meta.last_synced_at)
            : false,
        });
        throw new Error(AUTH_UNAVAILABLE_MESSAGE);
      }

      if (this.wasPreviouslyConnected()) {
        this.markNeedsReconnect();
      }
      throw new Error('ההתחברות ל-Google Calendar נכשלה. נסה להתחבר שוב.');
    }

    const accessToken =
      typeof exchangeResult.data.access_token === 'string' &&
      exchangeResult.data.access_token.length > 0
        ? exchangeResult.data.access_token
        : null;
    const expiresIn =
      typeof exchangeResult.data.expires_in === 'number' &&
      Number.isFinite(exchangeResult.data.expires_in) &&
      exchangeResult.data.expires_in > 0
        ? exchangeResult.data.expires_in
        : null;

    if (!accessToken || expiresIn === null) {
      this.authFallbackUntilMs = Date.now() + AUTH_FALLBACK_COOLDOWN_MS;
      this.setSyncState({
        status: this.wasPreviouslyConnected()
          ? 'needs_reconnect'
          : 'disconnected',
        last_synced_at: this.meta.last_synced_at,
        sync_token: null,
        error_message: AUTH_UNAVAILABLE_MESSAGE,
        is_using_cache: this.wasPreviouslyConnected()
          ? this.hasCachedEvents() || Boolean(this.meta.last_synced_at)
          : false,
      });
      throw new Error(AUTH_UNAVAILABLE_MESSAGE);
    }

    const rawBlob =
      exchangeResult.data.has_refresh !== false &&
      typeof exchangeResult.data.refresh_blob === 'string' &&
      exchangeResult.data.refresh_blob.trim().length > 0
        ? exchangeResult.data.refresh_blob.trim()
        : null;

    if (rawBlob) {
      this.refreshBlob = rawBlob;
      persistRefreshBlob(rawBlob);
      this.connectNotice = null;
    } else {
      this.refreshBlob = null;
      persistRefreshBlob(null);
      this.connectNotice = NO_REFRESH_TOKEN_WARNING;
    }

    this.token = {
      accessToken,
      expiresAtMs: Date.now() + expiresIn * 1000,
    };
    this.lastRenewAttemptMs = null;
    this.authFallbackUntilMs = null;
    persistStoredToken(this.token);
    this.meta.has_connected_before = true;
    if (
      typeof exchangeResult.data.scope === 'string' &&
      exchangeResult.data.scope.trim().length > 0
    ) {
      this.meta.granted_scopes = exchangeResult.data.scope.trim();
    }
    saveSyncMetadata(this.meta);
    this.scheduleProactiveRenewal();

    this.setSyncState({
      status: 'synced',
      last_synced_at: this.meta.last_synced_at,
      sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
      error_message: this.connectNotice,
      is_using_cache: false,
    });
    return this.getSyncState();
  }

  private async connectWithTokenClient(
    oauth2: GoogleAccountsOAuth2,
    clientId: string,
    options?: { prompt?: '' | 'consent' },
  ): Promise<CalendarSyncState> {
    const promptValue =
      options?.prompt !== undefined
        ? options.prompt
        : this.wasPreviouslyConnected()
          ? ''
          : 'consent';
    const loginHint = this.meta.account_email ?? undefined;

    const accessToken = await new Promise<{
      accessToken: string;
      expiresIn: number;
      scope?: string;
    }>((resolve, reject) => {
      let settled = false;
      const settleResolve = (val: {
        accessToken: string;
        expiresIn: number;
        scope?: string;
      }) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      const settleReject = (err: Error) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GCAL_SCOPES,
        ...(loginHint ? { login_hint: loginHint } : {}),
        callback: (response) => {
          if (response.error || !response.access_token) {
            if (this.wasPreviouslyConnected()) {
              this.markNeedsReconnect();
            }
            settleReject(
              new Error('ההתחברות ל-Google Calendar בוטלה או נדחתה.'),
            );
            return;
          }
          settleResolve({
            accessToken: response.access_token,
            expiresIn: response.expires_in ?? 3600,
            ...(typeof response.scope === 'string' && response.scope.trim()
              ? { scope: response.scope.trim() }
              : {}),
          });
        },
        error_callback: (err) => {
          if (this.wasPreviouslyConnected()) {
            this.markNeedsReconnect();
          }
          settleReject(this.mapGisPopupError(err));
        },
      });
      tokenClient.requestAccessToken({
        prompt: promptValue,
        ...(loginHint ? { login_hint: loginHint } : {}),
      });
    });

    this.connectNotice = null;
    this.token = {
      accessToken: accessToken.accessToken,
      expiresAtMs: Date.now() + accessToken.expiresIn * 1000,
    };
    this.lastRenewAttemptMs = null;
    persistStoredToken(this.token);
    this.meta.has_connected_before = true;
    if (accessToken.scope) {
      this.meta.granted_scopes = accessToken.scope;
    }
    saveSyncMetadata(this.meta);
    this.scheduleProactiveRenewal();

    this.setSyncState({
      status: 'synced',
      last_synced_at: this.meta.last_synced_at,
      sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
      error_message: null,
      is_using_cache: false,
    });
    return this.getSyncState();
  }

  reconnect(): Promise<CalendarSyncState> {
    return this.connect({ prompt: '' });
  }

  reconnectWithConsent(): Promise<CalendarSyncState> {
    return this.connect({ prompt: 'consent' });
  }

  disconnect(): void {
    this.clearProactiveRenewal();
    this.lastRenewAttemptMs = null;
    this.authFallbackUntilMs = null;
    this.connectNotice = null;

    const blobToRevoke = this.getRefreshBlob();
    const authBaseUrl = this.getCalendarAuthUrl();
    if (blobToRevoke && authBaseUrl && typeof fetch === 'function') {
      try {
        void fetch(`${authBaseUrl}/api/revoke`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_blob: blobToRevoke }),
          credentials: 'omit',
        }).catch(() => {
          // Best-effort revoke — ignore async failures
        });
      } catch {
        // Best-effort revoke — ignore synchronous failures
      }
    }

    this.refreshBlob = null;
    persistRefreshBlob(null);

    if (this.token) {
      const tokenToRevoke = this.token.accessToken;
      try {
        window.google?.accounts?.oauth2?.revoke(tokenToRevoke);
      } catch {
        // Safe cleanup even if GIS script is unloaded
      }
    }
    this.token = null;
    persistStoredToken(null);
    this.meta = createEmptySyncMetadata();
    saveSyncMetadata(this.meta);
    this.setSyncState({
      status: 'disconnected',
      last_synced_at: null,
      sync_token: null,
      error_message: null,
      is_using_cache: false,
    });
  }

  async listUserCalendars(): Promise<GoogleCalendarSummary[]> {
    const res = await this.fetchWithAuth<GoogleCalendarListResponse>(
      `${GCAL_API_BASE}/users/me/calendarList`,
    );
    const items = res.items ?? [];
    const primaryItem = items.find(
      (item) => item.primary && typeof item.id === 'string' && item.id.includes('@'),
    );
    if (primaryItem) {
      const normalizedEmail = primaryItem.id.trim();
      if (this.meta.account_email !== normalizedEmail) {
        this.meta.account_email = normalizedEmail;
        saveSyncMetadata(this.meta);
      }
    }
    return items.map((item) => ({
      id: item.id,
      summary: item.summary?.trim() || (item.primary ? 'יומן ראשי' : item.id),
      primary: Boolean(item.primary),
      backgroundColor: item.backgroundColor,
      accessRole: item.accessRole,
    }));
  }

  async ensureSprintCalendar(
    preferredCalendarId: string | null = null,
  ): Promise<string> {
    const calendars = await this.listUserCalendars();

    if (preferredCalendarId && preferredCalendarId !== 'primary') {
      const existingById = calendars.find((c) => c.id === preferredCalendarId);
      if (existingById) {
        this.meta.write_calendar_id = existingById.id;
        saveSyncMetadata(this.meta);
        return existingById.id;
      }
    }

    const existingByName = calendars.find(
      (c) => c.summary === SPRINT_CALENDAR_NAME,
    );
    if (existingByName) {
      this.meta.write_calendar_id = existingByName.id;
      saveSyncMetadata(this.meta);
      return existingByName.id;
    }

    try {
      const created = await this.fetchWithAuth<{ id: string }>(
        `${GCAL_API_BASE}/calendars`,
        {
          method: 'POST',
          body: JSON.stringify({
            summary: SPRINT_CALENDAR_NAME,
            description: 'בלוקי עבודה מתוכננים מאפליקציית מוכן לשלישי',
            timeZone: getBrowserTimeZone(),
          }),
        },
      );

      this.meta.write_calendar_id = created.id;
      saveSyncMetadata(this.meta);
      return created.id;
    } catch (error) {
      if (error instanceof GoogleApiError && error.status === 403) {
        this.meta.write_calendar_id = 'primary';
        saveSyncMetadata(this.meta);
        return 'primary';
      }
      throw error;
    }
  }

  async fetchEvents(
    rangeStartIso: string,
    rangeEndIso: string,
    calendarIds: string[] = ['primary'],
  ): Promise<CalendarEvent[]> {
    const targetCalendarIds = this.resolveReadCalendarIds(calendarIds);

    // Offline: never crash, return cached events gracefully
    if (isBrowserOffline()) {
      const cached = this.getCachedEvents(
        rangeStartIso,
        rangeEndIso,
        targetCalendarIds,
      );
      if (this.wasPreviouslyConnected() || cached.events.length > 0) {
        this.setSyncState({
          status:
            this.syncState.status === 'needs_reconnect'
              ? 'needs_reconnect'
              : 'synced',
          last_synced_at: cached.fetchedAt ?? this.meta.last_synced_at,
          sync_token: null,
          error_message: null,
          is_using_cache: true,
        });
      }
      return cached.events;
    }

    if (!this.isConnected()) {
      if (this.wasPreviouslyConnected() && this.isConfigured()) {
        this.setSyncState({
          ...this.syncState,
          status: 'syncing',
          error_message: null,
        });
        const refreshed = await this.trySilentRefresh();
        if (!refreshed) {
          const cached = this.getCachedEvents(
            rangeStartIso,
            rangeEndIso,
            targetCalendarIds,
          );
          if (!isBrowserOffline()) {
            this.setSyncState({
              status: 'needs_reconnect',
              last_synced_at: cached.fetchedAt ?? this.meta.last_synced_at,
              sync_token: null,
              error_message: null,
              is_using_cache: true,
            });
          } else {
            this.setSyncState({
              status:
                this.syncState.status === 'needs_reconnect'
                  ? 'needs_reconnect'
                  : 'synced',
              last_synced_at: cached.fetchedAt ?? this.meta.last_synced_at,
              sync_token: null,
              error_message: null,
              is_using_cache: true,
            });
          }
          return cached.events;
        }
      } else {
        this.setSyncState({
          status: 'disconnected',
          last_synced_at: this.meta.last_synced_at,
          sync_token: null,
          error_message: null,
          is_using_cache: false,
        });
        return [];
      }
    }

    this.setSyncState({
      ...this.syncState,
      status: 'syncing',
      error_message: this.connectNotice,
    });

    try {
      const rangeStartMs = new Date(rangeStartIso).getTime();
      const rangeEndMs = new Date(rangeEndIso).getTime();
      const allEvents: CalendarEvent[] = [];

      for (const calId of targetCalendarIds) {
        const events = await this.fetchCalendarEventsInRange(
          calId,
          rangeStartIso,
          rangeEndIso,
        );
        for (const ev of events) {
          const evStart = new Date(ev.start).getTime();
          const evEnd = new Date(ev.end).getTime();
          if (
            !Number.isNaN(rangeStartMs) &&
            !Number.isNaN(rangeEndMs) &&
            (evEnd <= rangeStartMs || evStart >= rangeEndMs)
          ) {
            continue;
          }
          allEvents.push(ev);
        }
      }

      const nowIso = new Date().toISOString();
      const rangeKey = buildRangeCacheKey(
        rangeStartIso,
        rangeEndIso,
        targetCalendarIds,
      );
      this.meta.has_connected_before = true;
      this.meta.last_synced_at = nowIso;
      this.meta.cached_ranges[rangeKey] = {
        fetched_at: nowIso,
        events: allEvents,
      };
      this.meta.cached_ranges = pruneCachedRanges(this.meta.cached_ranges);
      saveSyncMetadata(this.meta);

      this.setSyncState({
        status: 'synced',
        last_synced_at: nowIso,
        sync_token: null,
        error_message: this.connectNotice,
        is_using_cache: false,
      });

      return allEvents;
    } catch (error) {
      const cached = this.getCachedEvents(
        rangeStartIso,
        rangeEndIso,
        targetCalendarIds,
      );

      // Token expired / 401 after silent refresh attempt -> needs_reconnect + cached events
      if (
        error instanceof GoogleApiError &&
        error.status === 401
      ) {
        this.setSyncState({
          status: 'needs_reconnect',
          last_synced_at: cached.fetchedAt ?? this.meta.last_synced_at,
          sync_token: null,
          error_message: null,
          is_using_cache: true,
        });
        return cached.events;
      }

      // Network / offline error -> never crash, keep showing cached events
      if (error instanceof GoogleApiError && error.status === 0) {
        this.setSyncState({
          status:
            this.syncState.status === 'needs_reconnect'
              ? 'needs_reconnect'
              : this.isConnected() || this.wasPreviouslyConnected()
                ? 'synced'
                : 'error',
          last_synced_at: cached.fetchedAt ?? this.meta.last_synced_at,
          sync_token: null,
          error_message: null,
          is_using_cache: true,
        });
        return cached.events;
      }

      // Any other error -> preserve cached events and report safe Hebrew error
      const safeMessage =
        error instanceof GoogleApiError
          ? error.message
          : 'הסנכרון מול Google Calendar לא זמין כרגע.';
      this.setSyncState({
        status: this.isConnected()
          ? 'error'
          : this.wasPreviouslyConnected()
            ? 'needs_reconnect'
            : 'disconnected',
        last_synced_at: cached.fetchedAt ?? this.meta.last_synced_at,
        sync_token: null,
        error_message: safeMessage,
        is_using_cache: cached.events.length > 0 || Boolean(this.meta.last_synced_at),
      });
      return cached.events;
    }
  }

  async upsertSprintBlock(
    task: Task,
    writeCalendarId: string | null = null,
  ): Promise<string> {
    if (!this.isConnected()) {
      const refreshed = this.wasPreviouslyConnected()
        ? await this.trySilentRefresh()
        : false;
      if (!refreshed) {
        throw new Error('החיבור ליומן פג, לחץ להתחבר מחדש.');
      }
    }
    if (!task.scheduled_start || !task.scheduled_end) {
      throw new Error('למשימה אין שעות התחלה וסיום מתוזמנות לסנכרון.');
    }

    const calendarId = await this.ensureSprintCalendar(
      writeCalendarId ?? this.meta.write_calendar_id,
    );
    const timeZone = getBrowserTimeZone();

    const payload = {
      summary: task.title,
      description: buildSprintBlockDescription(task),
      start: {
        dateTime: toRfc3339(task.scheduled_start),
        timeZone,
      },
      end: {
        dateTime: toRfc3339(task.scheduled_end),
        timeZone,
      },
      reminders: {
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 5 }],
      },
      extendedProperties: {
        private: {
          rft_kind: 'sprint_block',
          readyForTuesdayTaskId: task.id,
          hat: task.hat,
          tier: task.tier,
        },
      },
    };

    if (task.google_event_id) {
      try {
        const updated = await this.fetchWithAuth<{ id: string }>(
          `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(task.google_event_id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        return updated.id || task.google_event_id;
      } catch (error) {
        if (
          !(
            error instanceof GoogleApiError &&
            (error.status === 404 || error.status === 410)
          )
        ) {
          throw error;
        }
      }
    }

    const created = await this.fetchWithAuth<{ id: string }>(
      `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return created.id;
  }

  async updateSprintBlockStatus(
    task: Task,
    writeCalendarId: string | null = null,
  ): Promise<void> {
    if (!this.isConnected() || !task.google_event_id) {
      return;
    }

    const calendarId =
      writeCalendarId ??
      this.meta.write_calendar_id ??
      (await this.ensureSprintCalendar(null));

    const payload = {
      summary: task.title,
      description: buildSprintBlockDescription(task),
      reminders: {
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 5 }],
      },
      extendedProperties: {
        private: {
          rft_kind: 'sprint_block',
          readyForTuesdayTaskId: task.id,
          hat: task.hat,
          tier: task.tier,
        },
      },
    };

    try {
      await this.fetchWithAuth<{ id: string }>(
        `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(task.google_event_id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      );
    } catch (error) {
      if (
        error instanceof GoogleApiError &&
        (error.status === 404 || error.status === 410)
      ) {
        return;
      }
      throw error;
    }
  }

  async upsertWeekSummary(
    sprint: WeeklySprint,
    tasks: Task[],
    writeCalendarId: string | null = null,
    schoolPlans?: Record<string, string[]>,
  ): Promise<string | null> {
    const previous = this.weekSummarySyncQueue.get(sprint.id);
    const run = async (): Promise<string | null> => {
      if (previous) {
        await previous.catch(() => {
          // Wait for prior in-flight sync for this sprint before proceeding
        });
      }
      return this.upsertWeekSummaryInternal(
        sprint,
        tasks,
        writeCalendarId,
        schoolPlans,
      );
    };

    const currentPromise = run();
    this.weekSummarySyncQueue.set(sprint.id, currentPromise);
    try {
      return await currentPromise;
    } finally {
      if (this.weekSummarySyncQueue.get(sprint.id) === currentPromise) {
        this.weekSummarySyncQueue.delete(sprint.id);
      }
    }
  }

  private async upsertWeekSummaryInternal(
    sprint: WeeklySprint,
    tasks: Task[],
    writeCalendarId: string | null = null,
    schoolPlans?: Record<string, string[]>,
  ): Promise<string | null> {
    if (!this.isConnected()) {
      if (!this.wasPreviouslyConnected()) {
        return null;
      }
      const refreshed = await this.trySilentRefresh();
      if (!refreshed) {
        return null;
      }
    }

    const calendarId = await this.ensureSprintCalendar(
      writeCalendarId ?? this.meta.write_calendar_id,
    );
    const payload = buildWeekSummaryEventPayload(
      sprint,
      tasks,
      undefined,
      schoolPlans,
    );

    const storedMap = loadWeekSummaryEventMap();
    const storedEventId = storedMap[sprint.id];
    if (storedEventId) {
      try {
        const updated = await this.fetchWithAuth<{ id: string }>(
          `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(storedEventId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        const resolvedId = updated.id || storedEventId;
        saveWeekSummaryEventId(sprint.id, resolvedId);
        return resolvedId;
      } catch (error) {
        if (
          !(
            error instanceof GoogleApiError &&
            (error.status === 404 || error.status === 410)
          )
        ) {
          throw error;
        }
      }
    }

    const searchParams = new URLSearchParams();
    searchParams.append('privateExtendedProperty', 'rft_kind=week_summary');
    searchParams.append('privateExtendedProperty', `rft_sprint_id=${sprint.id}`);
    searchParams.set('showDeleted', 'false');

    const found = await this.fetchWithAuth<GoogleEventsListResponse>(
      `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${searchParams.toString()}`,
    );
    const existingEvent = (found.items ?? []).find(
      (item) => item.status !== 'cancelled' && Boolean(item.id),
    );

    if (existingEvent) {
      const updated = await this.fetchWithAuth<{ id: string }>(
        `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(existingEvent.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      );
      const resolvedId = updated.id || existingEvent.id;
      saveWeekSummaryEventId(sprint.id, resolvedId);
      return resolvedId;
    }

    const created = await this.fetchWithAuth<{ id: string }>(
      `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    saveWeekSummaryEventId(sprint.id, created.id);
    return created.id;
  }

  async deleteSprintBlock(
    googleEventId: string,
    writeCalendarId: string | null = null,
  ): Promise<void> {
    if (!this.isConnected()) {
      return;
    }
    const calendarId = writeCalendarId ?? this.meta.write_calendar_id;
    if (!calendarId) {
      return;
    }
    try {
      await this.fetchWithAuth<void>(
        `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}`,
        { method: 'DELETE' },
      );
    } catch (error) {
      if (
        error instanceof GoogleApiError &&
        (error.status === 404 || error.status === 410)
      ) {
        return;
      }
      throw error;
    }
  }

  async upsertNightGuardReminder(
    config: NightGuardSettings,
    writeCalendarId: string | null = null,
  ): Promise<string> {
    if (!this.isConnected()) {
      const refreshed = this.wasPreviouslyConnected()
        ? await this.trySilentRefresh()
        : false;
      if (!refreshed) {
        throw new Error('יש להתחבר ל-Google Calendar לפני יצירת תזכורת לילה.');
      }
    }
    if (config.active_days.length === 0) {
      throw new Error('יש לבחור לפחות יום אחד בשבוע לתזכורת שומר הלילה.');
    }

    const calendarId = await this.ensureSprintCalendar(
      writeCalendarId ?? this.meta.write_calendar_id,
    );
    const timeZone = getBrowserTimeZone();
    const todayIso = formatLocalDateIsoFromDate(new Date());
    const startLocalIso = combineDateAndTimeIso(todayIso, config.lock_time);

    const warningMin = parseTimeToMinutes(config.warning_time);
    const lockMin = parseTimeToMinutes(config.lock_time);
    const sleepMin = parseTimeToMinutes(config.sleep_time);

    const normLockFromWarning =
      lockMin < warningMin ? lockMin + 1440 : lockMin;
    const warningLeadMinutes = Math.max(
      0,
      Math.min(180, normLockFromWarning - warningMin),
    );

    const sleepDurationRaw =
      sleepMin <= lockMin ? sleepMin + 1440 - lockMin : sleepMin - lockMin;
    const durationMinutes = Math.max(15, Math.min(120, sleepDurationRaw));
    const endLocalIso = addMinutesToIso(startLocalIso, durationMinutes);

    const byDay = Array.from(new Set(config.active_days))
      .sort((a, b) => a - b)
      .map((day) => ICAL_WEEKDAYS[day])
      .join(',');

    const overrides: Array<{ method: 'popup'; minutes: number }> = [];
    if (warningLeadMinutes > 0) {
      overrides.push({ method: 'popup', minutes: warningLeadMinutes });
    }
    overrides.push({ method: 'popup', minutes: 0 });

    const payload = {
      summary: 'שומר לילה – נעילת מסך וכיבוי (מוכן לשלישי)',
      description: [
        `התראת נחיתה ראשונה: ${config.warning_time}`,
        `נעילת Safari ואפליקציות: ${config.lock_time}`,
        `הרדמת Mac אוטומטית: ${config.sleep_time} (פתיחה ב-${config.unlock_time})`,
      ].join('\n'),
      start: {
        dateTime: toRfc3339(startLocalIso),
        timeZone,
      },
      end: {
        dateTime: toRfc3339(endLocalIso),
        timeZone,
      },
      recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${byDay}`],
      transparency: 'transparent',
      reminders: {
        useDefault: false,
        overrides,
      },
      extendedProperties: {
        private: {
          readyForTuesdayType: 'night_guard',
        },
      },
    };

    if (config.google_calendar_event_id) {
      try {
        const updated = await this.fetchWithAuth<{ id: string }>(
          `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(config.google_calendar_event_id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        return updated.id;
      } catch (error) {
        if (!(error instanceof GoogleApiError && error.status === 404)) {
          throw error;
        }
      }
    }

    const created = await this.fetchWithAuth<{ id: string }>(
      `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return created.id;
  }

  async deleteNightGuardReminder(
    googleEventId: string,
    writeCalendarId: string | null = null,
  ): Promise<void> {
    await this.deleteSprintBlock(googleEventId, writeCalendarId);
  }

  async upsertWeeklyReminders(
    writeCalendarId: string | null = null,
    now: Date = new Date(),
  ): Promise<WeeklyReminderEventIds> {
    if (!this.isConnected()) {
      const refreshed = this.wasPreviouslyConnected()
        ? await this.trySilentRefresh()
        : false;
      if (!refreshed) {
        throw new Error('יש להתחבר ל-Google Calendar לפני סנכרון תזכורות שבועיות.');
      }
    }

    const calendarId = await this.ensureSprintCalendar(
      writeCalendarId ?? this.meta.write_calendar_id,
    );
    const timeZone = getBrowserTimeZone();
    const storedMap = loadWeeklyReminderEventMap();
    const resolvedIds: Partial<Record<WeeklyReminderKey, string>> = {
      ...storedMap,
    };

    for (const key of ['motzash_planning', 'monday_wrapup'] as const) {
      const payload = buildWeeklyReminderPayload(key, timeZone, now);
      const storedEventId = resolvedIds[key];
      let savedId: string | null = null;

      if (storedEventId) {
        try {
          const updated = await this.fetchWithAuth<{ id: string }>(
            `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(storedEventId)}`,
            {
              method: 'PATCH',
              body: JSON.stringify(payload),
            },
          );
          savedId = updated.id || storedEventId;
        } catch (error) {
          if (
            !(
              error instanceof GoogleApiError &&
              (error.status === 404 || error.status === 410)
            )
          ) {
            throw error;
          }
        }
      }

      if (!savedId) {
        const searchParams = new URLSearchParams();
        searchParams.append('privateExtendedProperty', 'rft_kind=reminder');
        searchParams.append('privateExtendedProperty', `rft_reminder=${key}`);
        searchParams.set('showDeleted', 'false');

        const found = await this.fetchWithAuth<GoogleEventsListResponse>(
          `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${searchParams.toString()}`,
        );
        const existingEvent = (found.items ?? []).find(
          (item) => item.status !== 'cancelled' && Boolean(item.id),
        );

        if (existingEvent) {
          const updated = await this.fetchWithAuth<{ id: string }>(
            `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(existingEvent.id)}`,
            {
              method: 'PATCH',
              body: JSON.stringify(payload),
            },
          );
          savedId = updated.id || existingEvent.id;
        } else {
          const created = await this.fetchWithAuth<{ id: string }>(
            `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`,
            {
              method: 'POST',
              body: JSON.stringify(payload),
            },
          );
          savedId = created.id;
        }
      }

      resolvedIds[key] = savedId;
      saveWeeklyReminderEventMap(resolvedIds);
    }

    return {
      motzash_planning: resolvedIds.motzash_planning!,
      monday_wrapup: resolvedIds.monday_wrapup!,
    };
  }

  async removeWeeklyReminders(
    writeCalendarId: string | null = null,
  ): Promise<void> {
    if (!this.isConnected()) {
      const refreshed = this.wasPreviouslyConnected()
        ? await this.trySilentRefresh()
        : false;
      if (!refreshed) {
        throw new Error('יש להתחבר ל-Google Calendar לפני הסרת תזכורות שבועיות.');
      }
    }

    const calendarId =
      writeCalendarId ??
      this.meta.write_calendar_id ??
      (await this.ensureSprintCalendar(null));
    const storedMap = loadWeeklyReminderEventMap();
    const nextMap: Partial<Record<WeeklyReminderKey, string>> = { ...storedMap };

    for (const key of ['motzash_planning', 'monday_wrapup'] as const) {
      const idsToDelete = new Set<string>();
      const storedEventId = nextMap[key];
      if (storedEventId) {
        idsToDelete.add(storedEventId);
      } else {
        const searchParams = new URLSearchParams();
        searchParams.append('privateExtendedProperty', 'rft_kind=reminder');
        searchParams.append('privateExtendedProperty', `rft_reminder=${key}`);
        searchParams.set('showDeleted', 'false');

        const found = await this.fetchWithAuth<GoogleEventsListResponse>(
          `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${searchParams.toString()}`,
        );
        for (const item of found.items ?? []) {
          if (item.status !== 'cancelled' && item.id) {
            idsToDelete.add(item.id);
          }
        }
      }

      for (const eventId of idsToDelete) {
        try {
          await this.fetchWithAuth<void>(
            `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
            { method: 'DELETE' },
          );
        } catch (error) {
          if (
            !(
              error instanceof GoogleApiError &&
              (error.status === 404 || error.status === 410)
            )
          ) {
            throw error;
          }
        }
      }

      delete nextMap[key];
      saveWeeklyReminderEventMap(nextMap);
    }
  }

  private markNeedsReconnect(): void {
    this.connectNotice = null;
    this.setSyncState({
      status: 'needs_reconnect',
      last_synced_at: this.meta.last_synced_at,
      sync_token: null,
      error_message: null,
      is_using_cache: this.hasCachedEvents() || Boolean(this.meta.last_synced_at),
    });
  }

  private resolveReadCalendarIds(calendarIds?: string[]): string[] {
    const base =
      calendarIds && calendarIds.length > 0 ? calendarIds : ['primary'];
    return base.filter(
      (id) =>
        !this.meta.write_calendar_id ||
        this.meta.write_calendar_id === 'primary' ||
        id !== this.meta.write_calendar_id,
    );
  }

  private async fetchCalendarEventsInRange(
    calendarId: string,
    rangeStartIso: string,
    rangeEndIso: string,
  ): Promise<CalendarEvent[]> {
    const full = await this.fetchAllPages(calendarId, {
      timeMin: toRfc3339(rangeStartIso),
      timeMax: toRfc3339(rangeEndIso),
      singleEvents: 'true',
      orderBy: 'startTime',
    });

    const normalized = this.normalizeGoogleEvents(full.items, calendarId);
    this.meta.cached_events_by_calendar[calendarId] = normalized;
    saveSyncMetadata(this.meta);
    return normalized;
  }

  private async fetchAllPages(
    calendarId: string,
    baseParams: Record<string, string>,
  ): Promise<{ items: GoogleEventItem[]; nextSyncToken?: string }> {
    const items: GoogleEventItem[] = [];
    let pageToken: string | undefined;
    let nextSyncToken: string | undefined;

    do {
      const search = new URLSearchParams(baseParams);
      if (pageToken) {
        search.set('pageToken', pageToken);
      }
      const url = `${GCAL_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?${search.toString()}`;
      const page = await this.fetchWithAuth<GoogleEventsListResponse>(url);
      if (page.items) {
        items.push(...page.items);
      }
      pageToken = page.nextPageToken;
      if (page.nextSyncToken) {
        nextSyncToken = page.nextSyncToken;
      }
    } while (pageToken);

    return { items, nextSyncToken };
  }

  private normalizeGoogleEvents(
    items: GoogleEventItem[],
    calendarId: string,
  ): CalendarEvent[] {
    const events: CalendarEvent[] = [];
    for (const item of items) {
      if (item.status === 'cancelled') {
        continue;
      }
      if (item.transparency === 'transparent') {
        continue;
      }
      if (
        item.attendees?.some((a) => a.self && a.responseStatus === 'declined')
      ) {
        continue;
      }
      if (
        item.extendedProperties?.private?.readyForTuesdayTaskId ||
        item.extendedProperties?.private?.readyForTuesdayType === 'night_guard' ||
        item.extendedProperties?.private?.rft_kind === 'week_summary' ||
        item.extendedProperties?.private?.rft_kind === 'reminder'
      ) {
        continue;
      }
      const start = item.start?.dateTime;
      const end = item.end?.dateTime;
      if (!start || !end) {
        continue;
      }
      events.push({
        id: `gcal:${calendarId}:${item.id}`,
        source: 'google_external',
        title: item.summary?.trim() || 'אירוע מהיומן',
        start,
        end,
        calendar_id: calendarId,
        is_locked: true,
      });
    }
    return events;
  }

  private async fetchWithAuth<T>(
    url: string,
    init: RequestInit = {},
    allowSilentRetry = true,
  ): Promise<T> {
    if (!this.isConnected() || !this.token) {
      if (allowSilentRetry && this.wasPreviouslyConnected() && this.isConfigured()) {
        const refreshed = await this.trySilentRefresh();
        if (refreshed && this.token) {
          return this.fetchWithAuth<T>(url, init, false);
        }
        this.markNeedsReconnect();
        throw new GoogleApiError(401, 'החיבור ליומן פג, לחץ להתחבר מחדש.');
      }
      throw new GoogleApiError(401, 'אין חיבור פעיל ל-Google Calendar.');
    }

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.token.accessToken}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch {
      throw new GoogleApiError(
        0,
        'אין חיבור לרשת כרגע — מוצגים האירועים השמורים מהיומן.',
      );
    }

    if (response.status === 401) {
      this.token = null;
      persistStoredToken(null);
      if (allowSilentRetry && this.isConfigured()) {
        const refreshed = await this.trySilentRefresh();
        if (refreshed && this.token) {
          return this.fetchWithAuth<T>(url, init, false);
        }
      }
      this.markNeedsReconnect();
      throw new GoogleApiError(401, 'החיבור ליומן פג, לחץ להתחבר מחדש.');
    }

    if (!response.ok) {
      let body: GoogleApiErrorResponse | null = null;
      try {
        body = (await response.json()) as GoogleApiErrorResponse;
      } catch {
        // Ignore non-JSON error body
      }
      const reason = body?.error?.errors?.[0]?.reason;
      const rawMessage = body?.error?.message ?? '';

      if (
        reason === 'accessNotConfigured' ||
        rawMessage.includes('has not been used in project')
      ) {
        throw new GoogleApiError(
          response.status,
          'Google Calendar API אינו מופעל בפרויקט ב-Google Cloud Console. יש להפעיל אותו ולנסות שוב.',
        );
      }
      if (response.status === 403) {
        throw new GoogleApiError(
          response.status,
          'אין הרשאה מספקת לגישה ל-Google Calendar. נסה להתנתק ולהתחבר מחדש ולאשר את כל ההרשאות.',
        );
      }
      if (response.status === 429) {
        throw new GoogleApiError(
          response.status,
          'חריגה זמנית ממכסת הבקשות של Google Calendar. נסה שוב בעוד מספר שניות.',
        );
      }
      throw new GoogleApiError(
        response.status,
        'לא ניתן להשלים את הסנכרון מול Google Calendar כרגע. נסה שוב מאוחר יותר.',
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  private loadGisScript(): Promise<void> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('סביבת דפדפן נדרשת לחיבור Google.'));
    }
    if (window.google?.accounts?.oauth2) {
      return Promise.resolve();
    }
    if (this.gisLoadPromise) {
      return this.gisLoadPromise;
    }

    this.gisLoadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${GIS_SCRIPT_SRC}"]`,
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => {
            this.gisLoadPromise = null;
            reject(new Error('שגיאה בטעינת ספריית Google Identity.'));
          },
          { once: true },
        );
        return;
      }

      const script = document.createElement('script');
      script.src = GIS_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        this.gisLoadPromise = null;
        reject(new Error('שגיאה בטעינת ספריית ההזדהות של Google.'));
      };
      document.head.appendChild(script);
    });

    return this.gisLoadPromise;
  }
}

export const googleCalendarService = new GoogleCalendarService();
