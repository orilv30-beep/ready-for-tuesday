import type {
  CalendarEvent,
  CalendarProvider,
  CalendarSyncState,
  NightGuardSettings,
  Task,
  WeekdayIndex,
} from '../types';
import { HAT_META, SPRINT_CALENDAR_NAME } from '../lib/constants';
import {
  addMinutesToIso,
  combineDateAndTimeIso,
  parseTimeToMinutes,
} from '../lib/dateUtils';
import { formatLocalDateIsoFromDate } from '../lib/nightGuardEngine';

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
export const GCAL_SCOPES =
  'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const SYNC_META_STORAGE_KEY = 'ready_for_tuesday_gcal_meta_v1';
const TOKEN_SESSION_KEY = 'ready_for_tuesday_gcal_token_v1';
const CLIENT_ID_STORAGE_KEY = 'ready_for_tuesday_gcal_client_id_v1';

const GOOGLE_CLIENT_ID_REGEX = /^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/;

export function isValidGoogleClientId(value: string): boolean {
  return GOOGLE_CLIENT_ID_REGEX.test(value.trim());
}

export interface GoogleCalendarSummary {
  id: string;
  summary: string;
  primary: boolean;
  backgroundColor?: string;
  accessRole?: string;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisTokenClient;
  revoke: (token: string, done?: () => void) => void;
}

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
  last_synced_at: string | null;
  write_calendar_id: string | null;
  sync_tokens: Record<string, string>;
  cached_events_by_calendar: Record<string, CalendarEvent[]>;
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

function loadSyncMetadata(): SyncMetadata {
  const empty: SyncMetadata = {
    last_synced_at: null,
    write_calendar_id: null,
    sync_tokens: {},
    cached_events_by_calendar: {},
  };
  if (typeof window === 'undefined' || !window.localStorage) {
    return empty;
  }
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) {
      return empty;
    }
    const parsed = JSON.parse(raw) as Partial<SyncMetadata>;
    return {
      last_synced_at:
        typeof parsed.last_synced_at === 'string'
          ? parsed.last_synced_at
          : null,
      write_calendar_id:
        typeof parsed.write_calendar_id === 'string'
          ? parsed.write_calendar_id
          : null,
      sync_tokens:
        parsed.sync_tokens && typeof parsed.sync_tokens === 'object'
          ? parsed.sync_tokens
          : {},
      cached_events_by_calendar:
        parsed.cached_events_by_calendar &&
        typeof parsed.cached_events_by_calendar === 'object'
          ? parsed.cached_events_by_calendar
          : {},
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

function loadStoredToken(): StoredToken | null {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(TOKEN_SESSION_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<StoredToken>;
    if (
      typeof parsed.accessToken === 'string' &&
      typeof parsed.expiresAtMs === 'number' &&
      parsed.expiresAtMs > Date.now() + 30_000
    ) {
      return {
        accessToken: parsed.accessToken,
        expiresAtMs: parsed.expiresAtMs,
      };
    }
    window.sessionStorage.removeItem(TOKEN_SESSION_KEY);
    return null;
  } catch {
    return null;
  }
}

function persistStoredToken(token: StoredToken | null): void {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return;
  }
  try {
    if (!token) {
      window.sessionStorage.removeItem(TOKEN_SESSION_KEY);
    } else {
      window.sessionStorage.setItem(TOKEN_SESSION_KEY, JSON.stringify(token));
    }
  } catch {
    // Non-fatal sessionStorage failure
  }
}

export class GoogleCalendarService implements CalendarProvider {
  private token: StoredToken | null = loadStoredToken();
  private meta: SyncMetadata = loadSyncMetadata();
  private gisLoadPromise: Promise<void> | null = null;
  private syncState: CalendarSyncState = {
    status: this.token ? 'synced' : 'disconnected',
    last_synced_at: this.meta.last_synced_at,
    sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
    error_message: null,
  };

  getClientId(): string {
    return loadCustomClientId() || getEnvGoogleClientId();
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
      this.syncState = {
        ...this.syncState,
        status: this.isConnected() ? 'synced' : 'disconnected',
        error_message: null,
      };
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
    this.syncState = {
      ...this.syncState,
      status: this.isConnected() ? 'synced' : 'disconnected',
      error_message: null,
    };
  }

  isConfigured(): boolean {
    return this.getClientId().length > 0;
  }

  isConnected(): boolean {
    if (!this.token) {
      return false;
    }
    if (this.token.expiresAtMs <= Date.now() + 10_000) {
      this.token = null;
      persistStoredToken(null);
      this.syncState = {
        ...this.syncState,
        status: 'disconnected',
      };
      return false;
    }
    return true;
  }

  getSyncState(): CalendarSyncState {
    if (!this.isConnected() && this.syncState.status === 'synced') {
      return {
        ...this.syncState,
        status: 'disconnected',
      };
    }
    return { ...this.syncState };
  }

  getWriteCalendarId(): string | null {
    return this.meta.write_calendar_id;
  }

  async connect(): Promise<CalendarSyncState> {
    const clientId = this.getClientId();
    if (!clientId) {
      this.syncState = {
        status: 'disconnected',
        last_synced_at: this.meta.last_synced_at,
        sync_token: null,
        error_message:
          'חיבור Google Calendar טרם הוגדר. יש להזין מזהה לקוח (Client ID) במסך ההגדרות.',
      };
      throw new Error(
        'חיבור Google Calendar טרם הוגדר. יש להזין מזהה לקוח (Client ID) במסך ההגדרות.',
      );
    }

    if (!window.google?.accounts?.oauth2) {
      await this.loadGisScript();
    }
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      throw new Error('לא ניתן היה לטעון את רכיב ההזדהות של Google.');
    }

    const accessToken = await new Promise<{
      accessToken: string;
      expiresIn: number;
    }>((resolve, reject) => {
      let settled = false;
      const settleResolve = (val: {
        accessToken: string;
        expiresIn: number;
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
        callback: (response) => {
          if (response.error || !response.access_token) {
            settleReject(
              new Error(
                response.error_description ||
                  'ההתחברות ל-Google Calendar בוטלה או נדחתה.',
              ),
            );
            return;
          }
          settleResolve({
            accessToken: response.access_token,
            expiresIn: response.expires_in ?? 3600,
          });
        },
        error_callback: (err) => {
          if (err.type === 'popup_failed_to_open') {
            settleReject(
              new Error(
                'הדפדפן חסם את חלון ההתחברות של Google. יש לאפשר חלונות קופצים לאתר זה ולנסות שוב.',
              ),
            );
            return;
          }
          if (err.type === 'popup_closed') {
            settleReject(
              new Error('חלון ההתחברות של Google נסגר לפני השלמת האישור.'),
            );
            return;
          }
          settleReject(
            new Error(
              'התחברות Google נכשלה. ודא שכתובת האתר מוגדרת תחת Authorized JavaScript origins ב-Google Cloud.',
            ),
          );
        },
      });
      tokenClient.requestAccessToken({
        prompt: this.meta.last_synced_at ? '' : 'consent',
      });
    });

    this.token = {
      accessToken: accessToken.accessToken,
      expiresAtMs: Date.now() + accessToken.expiresIn * 1000,
    };
    persistStoredToken(this.token);

    this.syncState = {
      status: 'synced',
      last_synced_at: this.meta.last_synced_at,
      sync_token: Object.values(this.meta.sync_tokens)[0] ?? null,
      error_message: null,
    };
    return this.getSyncState();
  }

  disconnect(): void {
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
    this.meta = {
      last_synced_at: null,
      write_calendar_id: null,
      sync_tokens: {},
      cached_events_by_calendar: {},
    };
    saveSyncMetadata(this.meta);
    this.syncState = {
      status: 'disconnected',
      last_synced_at: null,
      sync_token: null,
      error_message: null,
    };
  }

  async listUserCalendars(): Promise<GoogleCalendarSummary[]> {
    const res = await this.fetchWithAuth<GoogleCalendarListResponse>(
      `${GCAL_API_BASE}/users/me/calendarList`,
    );
    return (res.items ?? []).map((item) => ({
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
    if (!this.isConnected()) {
      this.syncState = {
        status: 'disconnected',
        last_synced_at: this.meta.last_synced_at,
        sync_token: null,
        error_message: null,
      };
      return [];
    }

    this.syncState = {
      ...this.syncState,
      status: 'syncing',
      error_message: null,
    };

    try {
      const targetCalendarIds = (
        calendarIds.length > 0 ? calendarIds : ['primary']
      ).filter(
        (id) =>
          !this.meta.write_calendar_id ||
          this.meta.write_calendar_id === 'primary' ||
          id !== this.meta.write_calendar_id,
      );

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
      this.meta.last_synced_at = nowIso;
      saveSyncMetadata(this.meta);

      this.syncState = {
        status: 'synced',
        last_synced_at: nowIso,
        sync_token: null,
        error_message: null,
      };

      return allEvents;
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'הסנכרון מול Google Calendar נכשל.';
      this.syncState = {
        status: this.isConnected() ? 'error' : 'disconnected',
        last_synced_at: this.meta.last_synced_at,
        sync_token: null,
        error_message: message,
      };
      throw error;
    }
  }

  async upsertSprintBlock(
    task: Task,
    writeCalendarId: string | null = null,
  ): Promise<string> {
    if (!this.isConnected()) {
      throw new Error('יש להתחבר ל-Google Calendar לפני סנכרון בלוק עבודה.');
    }
    if (!task.scheduled_start || !task.scheduled_end) {
      throw new Error('למשימה אין שעות התחלה וסיום מתוזמנות לסנכרון.');
    }

    const calendarId = await this.ensureSprintCalendar(
      writeCalendarId ?? this.meta.write_calendar_id,
    );
    const timeZone = getBrowserTimeZone();
    const hatLabel = HAT_META[task.hat].label;

    const payload = {
      summary: task.title,
      description: `כובע: ${hatLabel}\nהגדרת סיום: ${task.done_definition}\nצעד ראשון: ${task.first_micro_step}`,
      start: {
        dateTime: toRfc3339(task.scheduled_start),
        timeZone,
      },
      end: {
        dateTime: toRfc3339(task.scheduled_end),
        timeZone,
      },
      extendedProperties: {
        private: {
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
      throw new Error('יש להתחבר ל-Google Calendar לפני יצירת תזכורת לילה.');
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
        item.extendedProperties?.private?.readyForTuesdayType === 'night_guard'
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
  ): Promise<T> {
    if (!this.isConnected() || !this.token) {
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
      throw new Error('שגיאת רשת בתקשורת מול Google Calendar.');
    }

    if (response.status === 401) {
      this.token = null;
      persistStoredToken(null);
      throw new GoogleApiError(
        401,
        'תוקף ההרשאה מול Google Calendar פג. יש להתחבר מחדש.',
      );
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
        rawMessage
          ? `שגיאת Google Calendar (${response.status}): ${rawMessage}`
          : `שגיאת Google Calendar (${response.status}).`,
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
