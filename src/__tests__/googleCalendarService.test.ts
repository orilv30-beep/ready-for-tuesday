import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cloneDefaultNightGuardSettings,
  SPRINT_CALENDAR_NAME,
} from '../lib/constants';
import { WEEK_SUMMARY_EVENT_SUMMARY } from '../lib/weekSummary';
import {
  AUTH_EXCHANGE_TIMEOUT_MS,
  AUTH_REFRESH_TIMEOUT_MS,
  AUTH_UNAVAILABLE_MESSAGE,
  DRIVE_APPDATA_SCOPE,
  GCAL_SCOPES,
  GoogleCalendarService,
  isValidGoogleClientId,
  LEGACY_TOKEN_SESSION_KEY,
  NO_REFRESH_TOKEN_WARNING,
  PROACTIVE_RENEW_LEAD_MS,
  REFRESH_BLOB_STORAGE_KEY,
  RENEW_THROTTLE_MS,
  RENEW_WINDOW_MS,
  shouldRenewToken,
  TOKEN_STORAGE_KEY,
  WEEK_SUMMARY_EVENTS_STORAGE_KEY,
  WEEKLY_REMINDER_EVENTS_STORAGE_KEY,
} from '../services/googleCalendarService';
import type { Task, WeeklySprint } from '../types';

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

function makeJsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('GoogleCalendarService', () => {
  let localStorageMock: Storage;
  let sessionStorageMock: Storage;
  let fetchMock: ReturnType<typeof vi.fn>;
  let mockOauth2: {
    initTokenClient: ReturnType<typeof vi.fn>;
    initCodeClient?: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    localStorageMock = createMemoryStorage();
    sessionStorageMock = createMemoryStorage();
    fetchMock = vi.fn();
    mockOauth2 = {
      initTokenClient: vi.fn(),
      revoke: vi.fn(),
    };

    const windowMock = {
      localStorage: localStorageMock,
      sessionStorage: sessionStorageMock,
      google: {
        accounts: {
          oauth2: mockOauth2,
        },
      },
    };

    vi.stubGlobal('window', windowMock);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('validates Google OAuth Client ID format accurately', () => {
    expect(
      isValidGoogleClientId('1234567890-abc_xyz.apps.googleusercontent.com'),
    ).toBe(true);
    expect(
      isValidGoogleClientId('  987654321-test.apps.googleusercontent.com  '),
    ).toBe(true);
    expect(isValidGoogleClientId('')).toBe(false);
    expect(isValidGoogleClientId('not-a-client-id')).toBe(false);
    expect(isValidGoogleClientId('123.apps.googleusercontent.com/extra')).toBe(
      false,
    );
  });

  it('persists and clears custom Client ID in localStorage and rejects malformed values', () => {
    const svc = new GoogleCalendarService();
    const validId = '11223344-myclient.apps.googleusercontent.com';

    expect(() => svc.setCustomClientId('bad-id')).toThrow(
      'מזהה הלקוח אינו תקין',
    );
    expect(svc.isConfigured()).toBe(false);

    svc.setCustomClientId(`  ${validId}  `);
    expect(svc.getClientId()).toBe(validId);
    expect(svc.getClientIdSource()).toBe('custom');
    expect(svc.isConfigured()).toBe(true);
    expect(localStorageMock.getItem('ready_for_tuesday_gcal_client_id_v1')).toBe(
      validId,
    );

    svc.setCustomClientId('   ');
    expect(svc.getClientId()).toBe('');
    expect(svc.isConfigured()).toBe(false);
  });

  it('includes calendar.app.created, calendar.events, calendarlist.readonly, and drive.appdata scopes', () => {
    const scopes = GCAL_SCOPES.split(/\s+/);
    expect(scopes).toContain(
      'https://www.googleapis.com/auth/calendar.app.created',
    );
    expect(scopes).toContain('https://www.googleapis.com/auth/calendar.events');
    expect(scopes).toContain(
      'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    );
    expect(scopes).toContain(DRIVE_APPDATA_SCOPE);
  });

  it('rejects cleanly on GIS error_callback without hanging for popup_closed and popup_failed_to_open', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: { error_callback?: (err: { type?: string }) => void }) => ({
        requestAccessToken: () => {
          config.error_callback?.({ type: 'popup_closed' });
        },
      }),
    );

    await expect(svc.connect()).rejects.toThrow(
      'חלון ההתחברות של Google נסגר לפני השלמת האישור.',
    );

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: { error_callback?: (err: { type?: string }) => void }) => ({
        requestAccessToken: () => {
          config.error_callback?.({ type: 'popup_failed_to_open' });
        },
      }),
    );

    await expect(svc.connect()).rejects.toThrow(
      'הדפדפן חסם את חלון ההתחברות של Google',
    );
  });

  it('creates secondary sprint calendar and falls back to primary on HTTP 403', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementation(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-1', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    // Case 1: Secondary calendar creation succeeds
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          items: [{ id: 'user@example.com', summary: 'Primary', primary: true }],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse(200, { id: 'sprint-cal-123' }),
      );

    const createdId = await svc.ensureSprintCalendar(null);
    expect(createdId).toBe('sprint-cal-123');
    expect(svc.getWriteCalendarId()).toBe('sprint-cal-123');

    // Case 2: POST /calendars returns 403 -> falls back cleanly to 'primary'
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          items: [{ id: 'user@example.com', summary: 'Primary', primary: true }],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse(403, {
          error: { message: 'Insufficient Permission' },
        }),
      );

    const fallbackId = await svc.ensureSprintCalendar(null);
    expect(fallbackId).toBe('primary');
    expect(svc.getWriteCalendarId()).toBe('primary');
  });

  it('fetches events by timeMin/timeMax across weeks and filters cancelled, transparent, declined, and app-owned blocks', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementation(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-2', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    // Even if write_calendar_id fell back to 'primary', primary calendar must still be read
    localStorageMock.setItem(
      'ready_for_tuesday_gcal_meta_v1',
      JSON.stringify({
        last_synced_at: null,
        write_calendar_id: 'primary',
        sync_tokens: {},
        cached_events_by_calendar: {},
      }),
    );
    const svcWithPrimaryWrite = new GoogleCalendarService();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'keep-1',
            status: 'confirmed',
            summary: 'פגישת צוות',
            start: { dateTime: '2026-12-20T09:00:00Z' },
            end: { dateTime: '2026-12-20T10:00:00Z' },
          },
          {
            id: 'skip-cancelled',
            status: 'cancelled',
            summary: 'מבוטל',
            start: { dateTime: '2026-12-20T10:00:00Z' },
            end: { dateTime: '2026-12-20T11:00:00Z' },
          },
          {
            id: 'skip-free',
            status: 'confirmed',
            transparency: 'transparent',
            summary: 'תזכורת פנויה',
            start: { dateTime: '2026-12-20T11:00:00Z' },
            end: { dateTime: '2026-12-20T12:00:00Z' },
          },
          {
            id: 'skip-declined',
            status: 'confirmed',
            summary: 'נדחה',
            attendees: [{ self: true, responseStatus: 'declined' }],
            start: { dateTime: '2026-12-20T12:00:00Z' },
            end: { dateTime: '2026-12-20T13:00:00Z' },
          },
          {
            id: 'skip-app-block',
            status: 'confirmed',
            summary: 'בלוק ספרינט עצמי',
            extendedProperties: {
              private: { readyForTuesdayTaskId: 'task-99' },
            },
            start: { dateTime: '2026-12-20T13:00:00Z' },
            end: { dateTime: '2026-12-20T14:00:00Z' },
          },
        ],
      }),
    );

    const week1Events = await svcWithPrimaryWrite.fetchEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(week1Events).toHaveLength(1);
    expect(week1Events[0]?.title).toBe('פגישת צוות');

    const firstUrl = new URL(fetchMock.mock.calls[0]![0] as string);
    expect(firstUrl.searchParams.get('singleEvents')).toBe('true');
    expect(firstUrl.searchParams.get('orderBy')).toBe('startTime');
    expect(firstUrl.searchParams.get('timeMin')).toBe('2026-12-20T00:00:00.000Z');
    expect(firstUrl.searchParams.get('timeMax')).toBe('2026-12-22T00:00:00.000Z');
    expect(firstUrl.searchParams.has('syncToken')).toBe(false);

    // Fetch a different week cleanly with updated timeMin/timeMax
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'week2-1',
            status: 'confirmed',
            summary: 'שיעור שבוע הבא',
            start: { dateTime: '2026-12-27T08:30:00Z' },
            end: { dateTime: '2026-12-27T09:30:00Z' },
          },
        ],
      }),
    );

    const week2Events = await svcWithPrimaryWrite.fetchEvents(
      '2026-12-27T00:00:00Z',
      '2026-12-29T00:00:00Z',
      ['primary'],
    );
    expect(week2Events).toHaveLength(1);
    expect(week2Events[0]?.title).toBe('שיעור שבוע הבא');
    const secondUrl = new URL(fetchMock.mock.calls[1]![0] as string);
    expect(secondUrl.searchParams.get('timeMin')).toBe('2026-12-27T00:00:00.000Z');
  });

  it('maps Google API accessNotConfigured error to Hebrew guidance message', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementation(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-3', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(403, {
        error: {
          message: 'Google Calendar API has not been used in project 12345 before or it is disabled.',
          errors: [{ reason: 'accessNotConfigured' }],
        },
      }),
    );

    await expect(svc.listUserCalendars()).rejects.toThrow(
      'Google Calendar API אינו מופעל בפרויקט ב-Google Cloud Console',
    );
  });

  it('upserts and deletes recurring Night Guard reminder with popup overrides and skips it in fetchEvents', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementation(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-night', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    localStorageMock.setItem(
      'ready_for_tuesday_gcal_meta_v1',
      JSON.stringify({
        last_synced_at: null,
        write_calendar_id: 'sprint-cal-id',
        sync_tokens: {},
        cached_events_by_calendar: {},
      }),
    );
    const connectedSvc = new GoogleCalendarService();
    const nightConfig = cloneDefaultNightGuardSettings();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'sprint-cal-id',
            summary: 'מוכן לשלישי – ספרינט',
            primary: false,
          },
        ],
      }),
    );
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, { id: 'night-event-1' }),
    );
    const createdId = await connectedSvc.upsertNightGuardReminder(
      nightConfig,
      'sprint-cal-id',
    );
    expect(createdId).toBe('night-event-1');

    const postInit = fetchMock.mock.calls[1]![1] as RequestInit;
    const sentBody = JSON.parse(postInit.body as string) as {
      recurrence: string[];
      transparency: string;
      reminders: {
        useDefault: boolean;
        overrides: Array<{ method: string; minutes: number }>;
      };
      extendedProperties: { private: Record<string, string> };
    };
    expect(sentBody.recurrence).toEqual(['RRULE:FREQ=WEEKLY;BYDAY=SU,MO,TU,WE,TH']);
    expect(sentBody.transparency).toBe('transparent');
    expect(sentBody.reminders.useDefault).toBe(false);
    expect(sentBody.reminders.overrides).toEqual([
      { method: 'popup', minutes: 15 },
      { method: 'popup', minutes: 0 },
    ]);
    expect(sentBody.extendedProperties.private.readyForTuesdayType).toBe(
      'night_guard',
    );

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'night-event-1',
            status: 'confirmed',
            summary: 'שומר לילה',
            extendedProperties: {
              private: { readyForTuesdayType: 'night_guard' },
            },
            start: { dateTime: '2026-12-20T23:15:00Z' },
            end: { dateTime: '2026-12-20T23:30:00Z' },
          },
        ],
      }),
    );

    const fetched = await connectedSvc.fetchEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(fetched).toHaveLength(0);

    fetchMock.mockResolvedValueOnce({ ok: true, status: 204 } as Response);
    await connectedSvc.deleteNightGuardReminder('night-event-1', 'sprint-cal-id');
    expect(fetchMock.mock.calls[3]![0]).toContain('/events/night-event-1');
    expect((fetchMock.mock.calls[3]![1] as RequestInit).method).toBe('DELETE');
  });

  it('caches fetched events with fetched_at in localStorage and returns them after tab close when silent refresh fails', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-live', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'ev-cached-1',
            status: 'confirmed',
            summary: 'ישיבת צוות חשובה',
            start: { dateTime: '2026-12-20T09:00:00Z' },
            end: { dateTime: '2026-12-20T10:30:00Z' },
          },
        ],
      }),
    );

    const liveEvents = await svc.fetchEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(liveEvents).toHaveLength(1);
    expect(liveEvents[0]?.title).toBe('ישיבת צוות חשובה');

    // Simulate reopening after token expired (>1h later): remove token from localStorage, cache persists.
    // Cold start must NOT immediately show needs_reconnect before silent refresh actually fails.
    sessionStorageMock.clear();
    localStorageMock.removeItem(TOKEN_STORAGE_KEY);
    const reopenedSvc = new GoogleCalendarService();
    expect(reopenedSvc.wasPreviouslyConnected()).toBe(true);
    expect(reopenedSvc.getSyncState().status).toBe('synced');
    expect(reopenedSvc.getSyncState().is_using_cache).toBe(true);

    const cached = reopenedSvc.getCachedEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(cached.events).toHaveLength(1);
    expect(cached.events[0]?.title).toBe('ישיבת צוות חשובה');
    expect(cached.fetchedAt).toBeTruthy();

    // Silent refresh fails (requires interaction) -> must enter needs_reconnect and return cached events
    const requestedPrompts: Array<string | undefined> = [];
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { error?: string }) => void;
      }) => ({
        requestAccessToken: (override?: { prompt?: string }) => {
          requestedPrompts.push(override?.prompt);
          config.callback({ error: 'interaction_required' });
        },
      }),
    );

    const fallbackEvents = await reopenedSvc.fetchEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(requestedPrompts).toEqual(['']);
    expect(fallbackEvents).toHaveLength(1);
    expect(fallbackEvents[0]?.title).toBe('ישיבת צוות חשובה');
    expect(reopenedSvc.getSyncState().status).toBe('needs_reconnect');
    expect(reopenedSvc.getSyncState().is_using_cache).toBe(true);
    expect(reopenedSvc.getSyncState().error_message).toBeNull();
  });

  it('attempts silent token refresh with prompt:"" on 401 and retries request transparently', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-expired', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    // First API call returns 401; silent refresh issues a fresh token; retry succeeds
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse(401, { error: { message: 'Invalid Credentials' } }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          items: [
            {
              id: 'ev-after-refresh',
              status: 'confirmed',
              summary: 'שיעור אחרי רענון שקט',
              start: { dateTime: '2026-12-21T10:00:00Z' },
              end: { dateTime: '2026-12-21T11:00:00Z' },
            },
          ],
        }),
      );

    const silentPrompts: Array<string | undefined> = [];
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: (override?: { prompt?: string }) => {
          silentPrompts.push(override?.prompt);
          config.callback({ access_token: 'tok-fresh', expires_in: 3600 });
        },
      }),
    );

    const events = await svc.fetchEvents(
      '2026-12-21T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(silentPrompts).toEqual(['']);
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('שיעור אחרי רענון שקט');
    expect(svc.getSyncState().status).toBe('synced');
    expect(svc.getSyncState().is_using_cache).toBe(false);
  });

  it('sets needs_reconnect on 401 when silent refresh fails and recovers on interactive reconnect', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-init', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    // Populate cache first
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'cached-before-401',
            status: 'confirmed',
            summary: 'אירוע שמור במטמון',
            start: { dateTime: '2026-12-21T08:00:00Z' },
            end: { dateTime: '2026-12-21T09:00:00Z' },
          },
        ],
      }),
    );
    await svc.fetchEvents(
      '2026-12-21T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );

    // Next fetch gets 401 and silent refresh fails (popup blocked)
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(401, { error: { message: 'Token revoked' } }),
    );
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: { error_callback?: (err: { type?: string }) => void }) => ({
        requestAccessToken: () => {
          config.error_callback?.({ type: 'popup_failed_to_open' });
        },
      }),
    );

    const eventsOn401 = await svc.fetchEvents(
      '2026-12-21T00:00:00Z',
      '2026-12-22T00:00:00Z',
      ['primary'],
    );
    expect(eventsOn401).toHaveLength(1);
    expect(eventsOn401[0]?.title).toBe('אירוע שמור במטמון');
    expect(svc.getSyncState().status).toBe('needs_reconnect');

    // Interactive reconnect recovers cleanly
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-reconnected', expires_in: 3600 });
        },
      }),
    );
    const reconnectedState = await svc.reconnect();
    expect(reconnectedState.status).toBe('synced');
    expect(svc.isConnected()).toBe(true);
  });

  it('returns cached events without crashing when offline or network fails', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-net', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'offline-kept',
            status: 'confirmed',
            summary: 'אירוע זמין אופליין',
            start: { dateTime: '2026-12-22T10:00:00Z' },
            end: { dateTime: '2026-12-22T11:00:00Z' },
          },
        ],
      }),
    );
    await svc.fetchEvents(
      '2026-12-22T00:00:00Z',
      '2026-12-23T00:00:00Z',
      ['primary'],
    );

    // Simulate network failure (offline)
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const offlineEvents = await svc.fetchEvents(
      '2026-12-22T00:00:00Z',
      '2026-12-23T00:00:00Z',
      ['primary'],
    );
    expect(offlineEvents).toHaveLength(1);
    expect(offlineEvents[0]?.title).toBe('אירוע זמין אופליין');
    expect(svc.getSyncState().is_using_cache).toBe(true);
    expect(svc.getSyncState().error_message).toBeNull();
  });

  describe('shouldRenewToken', () => {
    it('evaluates 10-minute boundary, expiry, missing token, and 1-minute throttle accurately', () => {
      const now = 1_700_000_000_000;

      // More than 10 minutes left -> do not renew
      expect(shouldRenewToken(now, now + RENEW_WINDOW_MS + 1, null)).toBe(false);
      expect(shouldRenewToken(now, now + 30 * 60_000, null)).toBe(false);

      // Exactly 10 minutes left or less -> renew
      expect(shouldRenewToken(now, now + RENEW_WINDOW_MS, null)).toBe(true);
      expect(shouldRenewToken(now, now + 5 * 60_000, null)).toBe(true);

      // Already expired or missing token -> renew
      expect(shouldRenewToken(now, now - 1_000, null)).toBe(true);
      expect(shouldRenewToken(now, null, null)).toBe(true);

      // Throttled within 1 minute even if expired or missing
      expect(shouldRenewToken(now, now - 5_000, now - RENEW_THROTTLE_MS + 1)).toBe(
        false,
      );
      expect(shouldRenewToken(now, null, now - 10_000)).toBe(false);

      // Allowed once 1-minute throttle window has elapsed
      expect(shouldRenewToken(now, now - 5_000, now - RENEW_THROTTLE_MS)).toBe(
        true,
      );
      expect(
        shouldRenewToken(now, now + 4 * 60_000, now - RENEW_THROTTLE_MS - 1_000),
      ).toBe(true);
    });
  });

  it('persists token in localStorage across session restarts, migrates legacy sessionStorage once, ignores expired tokens, and removes on disconnect', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-persisted', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    // Token is stored in localStorage, not sessionStorage
    const storedRaw = localStorageMock.getItem(TOKEN_STORAGE_KEY);
    expect(storedRaw).toBeTruthy();
    expect(sessionStorageMock.getItem(LEGACY_TOKEN_SESSION_KEY)).toBeNull();

    // Clearing sessionStorage (iOS PWA close/reopen) keeps user connected
    sessionStorageMock.clear();
    const reopened = new GoogleCalendarService();
    expect(reopened.isConnected()).toBe(true);
    expect(reopened.getSyncState().status).toBe('synced');

    // Disconnect clears stored token completely
    reopened.disconnect();
    expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(reopened.isConnected()).toBe(false);
    expect(reopened.getSyncState().status).toBe('disconnected');

    // One-time migration from legacy sessionStorage key
    const futureExpiry = Date.now() + 30 * 60_000;
    sessionStorageMock.setItem(
      LEGACY_TOKEN_SESSION_KEY,
      JSON.stringify({ accessToken: 'tok-legacy', expiresAtMs: futureExpiry }),
    );
    const migratedSvc = new GoogleCalendarService();
    expect(migratedSvc.isConnected()).toBe(true);
    expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain('tok-legacy');
    expect(sessionStorageMock.getItem(LEGACY_TOKEN_SESSION_KEY)).toBeNull();

    // Expired token in localStorage is never loaded and is purged
    localStorageMock.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ accessToken: 'tok-expired', expiresAtMs: Date.now() - 10_000 }),
    );
    const expiredSvc = new GoogleCalendarService();
    expect(expiredSvc.isConnected()).toBe(false);
    expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('saves primary account email from calendarList and passes login_hint on silent refresh and interactive reconnect', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-init', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          { id: 'secondary@group.calendar.google.com', summary: 'Work', primary: false },
          { id: 'teacher@example.com', summary: 'Primary', primary: true },
        ],
      }),
    );
    await svc.listUserCalendars();
    expect(svc.getAccountEmail()).toBe('teacher@example.com');

    // Simulate reload with expired token -> silent refresh should pass login_hint
    localStorageMock.removeItem(TOKEN_STORAGE_KEY);
    const reloaded = new GoogleCalendarService();
    expect(reloaded.getAccountEmail()).toBe('teacher@example.com');

    const initHints: Array<string | undefined> = [];
    const reqArgs: Array<{ prompt?: string; login_hint?: string } | undefined> = [];

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        login_hint?: string;
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => {
        initHints.push(config.login_hint);
        return {
          requestAccessToken: (override?: { prompt?: string; login_hint?: string }) => {
            reqArgs.push(override);
            config.callback({ access_token: 'tok-silent', expires_in: 3600 });
          },
        };
      },
    );

    const silentOk = await reloaded.trySilentRefresh();
    expect(silentOk).toBe(true);
    expect(initHints).toEqual(['teacher@example.com']);
    expect(reqArgs).toEqual([{ prompt: '', login_hint: 'teacher@example.com' }]);

    // Interactive reconnect also passes login_hint and prompt:''
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        login_hint?: string;
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => {
        initHints.push(config.login_hint);
        return {
          requestAccessToken: (override?: { prompt?: string; login_hint?: string }) => {
            reqArgs.push(override);
            config.callback({ access_token: 'tok-reconnected', expires_in: 3600 });
          },
        };
      },
    );

    await reloaded.reconnect();
    expect(initHints).toEqual(['teacher@example.com', 'teacher@example.com']);
    expect(reqArgs[1]).toEqual({ prompt: '', login_hint: 'teacher@example.com' });
  });

  it('never enters needs_reconnect on successful silent refresh and enters needs_reconnect only on actual failure while preserving cached events', async () => {
    const svc = new GoogleCalendarService();
    svc.setCustomClientId('123456-test.apps.googleusercontent.com');

    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-start', expires_in: 3600 });
        },
      }),
    );
    await svc.connect();

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        items: [
          {
            id: 'keep-cache-1',
            status: 'confirmed',
            summary: 'שיעור חשוב במטמון',
            start: { dateTime: '2026-12-20T09:00:00Z' },
            end: { dateTime: '2026-12-20T10:00:00Z' },
          },
        ],
      }),
    );
    await svc.fetchEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-21T00:00:00Z',
      ['primary'],
    );

    // Expire token and reopen: cold start does NOT enter needs_reconnect
    localStorageMock.removeItem(TOKEN_STORAGE_KEY);
    const coldSvc = new GoogleCalendarService();
    const observedStatuses: string[] = [coldSvc.getSyncState().status];
    coldSvc.subscribeSyncState((s) => observedStatuses.push(s.status));

    // Successful silent refresh must never raise needs_reconnect
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: {
        callback: (res: { access_token: string; expires_in: number }) => void;
      }) => ({
        requestAccessToken: () => {
          config.callback({ access_token: 'tok-renewed', expires_in: 3600 });
        },
      }),
    );
    const refreshed = await coldSvc.trySilentRefresh();
    expect(refreshed).toBe(true);
    expect(observedStatuses).not.toContain('needs_reconnect');
    expect(coldSvc.getSyncState().status).toBe('synced');

    // Failed silent refresh (popup_failed_to_open) marks needs_reconnect AND preserves cached events
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: { error_callback?: (err: { type?: string }) => void }) => ({
        requestAccessToken: () => {
          config.error_callback?.({ type: 'popup_failed_to_open' });
        },
      }),
    );
    const failed = await coldSvc.trySilentRefresh(5000, { force: true });
    expect(failed).toBe(false);
    expect(coldSvc.getSyncState().status).toBe('needs_reconnect');
    const cachedAfterFail = coldSvc.getCachedEvents(
      '2026-12-20T00:00:00Z',
      '2026-12-21T00:00:00Z',
      ['primary'],
    );
    expect(cachedAfterFail.events).toHaveLength(1);
    expect(cachedAfterFail.events[0]?.title).toBe('שיעור חשוב במטמון');

    // Interactive reconnect failing with popup_closed also preserves cached events and keeps needs_reconnect
    mockOauth2.initTokenClient.mockImplementationOnce(
      (config: { error_callback?: (err: { type?: string }) => void }) => ({
        requestAccessToken: () => {
          config.error_callback?.({ type: 'popup_closed' });
        },
      }),
    );
    await expect(coldSvc.reconnect()).rejects.toThrow('חלון ההתחברות של Google נסגר');
    expect(coldSvc.getSyncState().status).toBe('needs_reconnect');
    expect(
      coldSvc.getCachedEvents(
        '2026-12-20T00:00:00Z',
        '2026-12-21T00:00:00Z',
        ['primary'],
      ).events,
    ).toHaveLength(1);
  });

  it('schedules proactive silent renewal 5 minutes before token expiry', async () => {
    vi.useFakeTimers();
    try {
      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      mockOauth2.initTokenClient.mockImplementationOnce(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            config.callback({ access_token: 'tok-hour-1', expires_in: 3600 });
          },
        }),
      );
      await svc.connect();

      let proactiveRenewCalls = 0;
      mockOauth2.initTokenClient.mockImplementationOnce(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            proactiveRenewCalls += 1;
            config.callback({ access_token: 'tok-hour-2', expires_in: 3600 });
          },
        }),
      );

      // Advance to 5 minutes before expiry (55 minutes)
      await vi.advanceTimersByTimeAsync(3600 * 1000 - PROACTIVE_RENEW_LEAD_MS);
      expect(proactiveRenewCalls).toBe(1);
      expect(svc.getSyncState().status).toBe('synced');
      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain('tok-hour-2');

      svc.clearProactiveRenewal();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('durable OAuth auth-code & refresh-blob flow (VITE_CALENDAR_AUTH_URL)', () => {
    const AUTH_BASE_URL = 'https://auth.example.test';

    it('renews via POST /api/refresh without opening GIS or emitting needs_reconnect/disconnected, updating token, expiry, and rotated blob', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', `  ${AUTH_BASE_URL}/  `);
      localStorageMock.setItem(REFRESH_BLOB_STORAGE_KEY, 'synthetic-blob-v1');
      localStorageMock.setItem(
        'ready_for_tuesday_gcal_meta_v1',
        JSON.stringify({
          has_connected_before: true,
          last_synced_at: '2026-12-20T08:00:00.000Z',
          write_calendar_id: 'sprint-cal',
          account_email: 'teacher@example.com',
          sync_tokens: {},
          cached_events_by_calendar: {},
          cached_ranges: {},
        }),
      );

      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      const observedStatuses: string[] = [svc.getSyncState().status];
      svc.subscribeSyncState((s) => observedStatuses.push(s.status));

      expect(svc.getSyncState().status).toBe('synced');

      const beforeMs = Date.now();
      fetchMock.mockResolvedValueOnce(
        makeJsonResponse(200, {
          access_token: 'synthetic-refreshed-tok',
          expires_in: 3600,
          scope: GCAL_SCOPES,
          refresh_blob: 'synthetic-blob-v2',
        }),
      );

      const ok = await svc.trySilentRefresh();
      expect(ok).toBe(true);
      expect(mockOauth2.initTokenClient).not.toHaveBeenCalled();
      expect(observedStatuses).not.toContain('needs_reconnect');
      expect(observedStatuses).not.toContain('disconnected');
      expect(svc.getSyncState().status).toBe('synced');
      expect(svc.isConnected()).toBe(true);
      expect(svc.getTokenExpiresAtMs()).toBeGreaterThanOrEqual(
        beforeMs + 3590 * 1000,
      );
      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain(
        'synthetic-refreshed-tok',
      );
      expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBe(
        'synthetic-blob-v2',
      );

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
        string,
        RequestInit,
      ];
      expect(calledUrl).toBe(`${AUTH_BASE_URL}/api/refresh`);
      expect(calledInit.method).toBe('POST');
      expect(calledInit.credentials).toBe('omit');
      expect(calledInit.headers).toEqual({
        'Content-Type': 'application/json',
      });
      expect(JSON.parse(calledInit.body as string)).toEqual({
        refresh_blob: 'synthetic-blob-v1',
      });

      svc.clearProactiveRenewal();
    });

    it('deletes refresh_blob and marks needs_reconnect without calling GIS on 400 invalid_grant or invalid_blob', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', AUTH_BASE_URL);

      for (const errorCode of ['invalid_grant', 'invalid_blob'] as const) {
        mockOauth2.initTokenClient.mockClear();
        fetchMock.mockClear();
        localStorageMock.clear();
        localStorageMock.setItem(
          REFRESH_BLOB_STORAGE_KEY,
          `synthetic-blob-${errorCode}`,
        );

        const svc = new GoogleCalendarService();
        svc.setCustomClientId('123456-test.apps.googleusercontent.com');

        fetchMock.mockResolvedValueOnce(
          makeJsonResponse(400, { error: errorCode }),
        );

        const ok = await svc.trySilentRefresh();
        expect(ok).toBe(false);
        expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBeNull();
        expect(svc.getSyncState().status).toBe('needs_reconnect');
        expect(mockOauth2.initTokenClient).not.toHaveBeenCalled();
      }
    });

    it('falls back to GIS token flow and preserves refresh_blob on network error, 502, and timeout', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', AUTH_BASE_URL);

      // 1. Network failure -> falls back to GIS token flow and keeps blob
      localStorageMock.setItem(REFRESH_BLOB_STORAGE_KEY, 'synthetic-blob-keep');
      const svcNet = new GoogleCalendarService();
      svcNet.setCustomClientId('123456-test.apps.googleusercontent.com');

      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      mockOauth2.initTokenClient.mockImplementationOnce(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            config.callback({
              access_token: 'synthetic-gis-fallback-1',
              expires_in: 3600,
            });
          },
        }),
      );

      expect(await svcNet.trySilentRefresh()).toBe(true);
      expect(mockOauth2.initTokenClient).toHaveBeenCalledTimes(1);
      expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBe(
        'synthetic-blob-keep',
      );
      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain(
        'synthetic-gis-fallback-1',
      );
      svcNet.clearProactiveRenewal();

      // 2. HTTP 502 -> falls back to GIS token flow and keeps blob
      localStorageMock.removeItem(TOKEN_STORAGE_KEY);
      const svc502 = new GoogleCalendarService();
      svc502.setCustomClientId('123456-test.apps.googleusercontent.com');

      fetchMock.mockResolvedValueOnce(
        makeJsonResponse(502, { error: 'upstream_unreachable' }),
      );
      mockOauth2.initTokenClient.mockImplementationOnce(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            config.callback({
              access_token: 'synthetic-gis-fallback-502',
              expires_in: 3600,
            });
          },
        }),
      );

      expect(await svc502.trySilentRefresh()).toBe(true);
      expect(mockOauth2.initTokenClient).toHaveBeenCalledTimes(2);
      expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBe(
        'synthetic-blob-keep',
      );
      svc502.clearProactiveRenewal();

      // 3. Timeout via AbortController -> falls back to GIS token flow and keeps blob
      vi.useFakeTimers();
      try {
        localStorageMock.removeItem(TOKEN_STORAGE_KEY);
        const svcTimeout = new GoogleCalendarService();
        svcTimeout.setCustomClientId('123456-test.apps.googleusercontent.com');

        fetchMock.mockImplementationOnce(
          (_url: string, init?: RequestInit) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
              });
            }),
        );
        mockOauth2.initTokenClient.mockImplementationOnce(
          (config: {
            callback: (res: {
              access_token: string;
              expires_in: number;
            }) => void;
          }) => ({
            requestAccessToken: () => {
              config.callback({
                access_token: 'synthetic-gis-fallback-timeout',
                expires_in: 3600,
              });
            },
          }),
        );

        const refreshPromise = svcTimeout.trySilentRefresh();
        await vi.advanceTimersByTimeAsync(AUTH_REFRESH_TIMEOUT_MS);
        expect(await refreshPromise).toBe(true);
        expect(mockOauth2.initTokenClient).toHaveBeenCalledTimes(3);
        expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBe(
          'synthetic-blob-keep',
        );
        svcTimeout.clearProactiveRenewal();
      } finally {
        vi.useRealTimers();
      }
    });

    it('connects via initCodeClient + POST /api/exchange, stores token and refresh_blob, and does not invoke initTokenClient', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', `${AUTH_BASE_URL}/`);
      localStorageMock.setItem(
        'ready_for_tuesday_gcal_meta_v1',
        JSON.stringify({
          has_connected_before: false,
          last_synced_at: null,
          write_calendar_id: null,
          account_email: 'teacher@example.com',
          sync_tokens: {},
          cached_events_by_calendar: {},
          cached_ranges: {},
        }),
      );

      let capturedConfig: {
        client_id: string;
        scope: string;
        ux_mode: string;
        login_hint?: string;
      } | null = null;
      mockOauth2.initCodeClient = vi.fn((config) => {
        capturedConfig = config;
        return {
          requestCode: () => {
            config.callback({ code: 'synthetic-auth-code-1' });
          },
        };
      });

      fetchMock.mockResolvedValueOnce(
        makeJsonResponse(200, {
          access_token: 'synthetic-access-1',
          expires_in: 3600,
          scope: GCAL_SCOPES,
          refresh_blob: 'synthetic-blob-saved',
        }),
      );

      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      const state = await svc.connect();
      expect(state.status).toBe('synced');
      expect(state.error_message).toBeNull();
      expect(mockOauth2.initCodeClient).toHaveBeenCalledTimes(1);
      expect(mockOauth2.initTokenClient).not.toHaveBeenCalled();
      expect(capturedConfig).toMatchObject({
        client_id: '123456-test.apps.googleusercontent.com',
        scope: GCAL_SCOPES,
        ux_mode: 'popup',
        login_hint: 'teacher@example.com',
      });

      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain(
        'synthetic-access-1',
      );
      expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBe(
        'synthetic-blob-saved',
      );

      const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
        string,
        RequestInit,
      ];
      expect(calledUrl).toBe(`${AUTH_BASE_URL}/api/exchange`);
      expect(calledInit.method).toBe('POST');
      expect(calledInit.credentials).toBe('omit');
      expect(calledInit.headers).toEqual({
        'Content-Type': 'application/json',
      });
      expect(JSON.parse(calledInit.body as string)).toEqual({
        code: 'synthetic-auth-code-1',
      });

      svc.clearProactiveRenewal();
    });

    it('shows Hebrew warning and saves only access token when /api/exchange returns has_refresh:false', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', AUTH_BASE_URL);
      mockOauth2.initCodeClient = vi.fn((config) => ({
        requestCode: () => {
          config.callback({ code: 'synthetic-code-no-refresh' });
        },
      }));

      fetchMock.mockResolvedValueOnce(
        makeJsonResponse(200, {
          access_token: 'synthetic-hour-only-tok',
          expires_in: 3600,
          scope: GCAL_SCOPES,
          has_refresh: false,
        }),
      );

      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      const state = await svc.connect();
      expect(state.status).toBe('synced');
      expect(state.error_message).toBe(NO_REFRESH_TOKEN_WARNING);
      expect(svc.isConnected()).toBe(true);
      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain(
        'synthetic-hour-only-tok',
      );
      expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBeNull();

      svc.clearProactiveRenewal();
    });

    it('handles /api/exchange network/timeout failure with fallback message and switches next click to GIS token flow', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', AUTH_BASE_URL);
      mockOauth2.initCodeClient = vi.fn((config) => ({
        requestCode: () => {
          config.callback({ code: 'synthetic-code-fail' });
        },
      }));

      // First click: /api/exchange network error -> throws Hebrew unavailable message, does NOT open a second popup
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      await expect(svc.connect()).rejects.toThrow(AUTH_UNAVAILABLE_MESSAGE);
      expect(mockOauth2.initCodeClient).toHaveBeenCalledTimes(1);
      expect(mockOauth2.initTokenClient).not.toHaveBeenCalled();

      // Next click within cooldown: uses GIS token flow directly
      mockOauth2.initTokenClient.mockImplementationOnce(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            config.callback({
              access_token: 'synthetic-next-click-tok',
              expires_in: 3600,
            });
          },
        }),
      );

      const fallbackState = await svc.connect();
      expect(fallbackState.status).toBe('synced');
      expect(mockOauth2.initCodeClient).toHaveBeenCalledTimes(1);
      expect(mockOauth2.initTokenClient).toHaveBeenCalledTimes(1);
      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain(
        'synthetic-next-click-tok',
      );
      svc.clearProactiveRenewal();

      // Also verify /api/exchange timeout aborts cleanly at ~10s
      vi.useFakeTimers();
      try {
        const svcTimeout = new GoogleCalendarService();
        svcTimeout.setCustomClientId('123456-test.apps.googleusercontent.com');

        fetchMock.mockImplementationOnce(
          (_url: string, init?: RequestInit) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
              });
            }),
        );

        const connectPromise = svcTimeout.connect();
        const rejectionCheck = expect(connectPromise).rejects.toThrow(
          AUTH_UNAVAILABLE_MESSAGE,
        );
        await vi.advanceTimersByTimeAsync(AUTH_EXCHANGE_TIMEOUT_MS);
        await rejectionCheck;
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps existing GIS token flow untouched when VITE_CALENDAR_AUTH_URL is unset or blank', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', '   ');
      mockOauth2.initCodeClient = vi.fn();
      mockOauth2.initTokenClient.mockImplementationOnce(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            config.callback({
              access_token: 'synthetic-legacy-gis-tok',
              expires_in: 3600,
            });
          },
        }),
      );

      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      const state = await svc.connect();
      expect(state.status).toBe('synced');
      expect(mockOauth2.initCodeClient).not.toHaveBeenCalled();
      expect(mockOauth2.initTokenClient).toHaveBeenCalledTimes(1);
      expect(fetchMock).not.toHaveBeenCalled();

      svc.clearProactiveRenewal();
    });

    it('sends best-effort POST /api/revoke without credentials and clears blob, token, and metadata on disconnect', async () => {
      vi.stubEnv('VITE_CALENDAR_AUTH_URL', AUTH_BASE_URL);
      localStorageMock.setItem(REFRESH_BLOB_STORAGE_KEY, 'synthetic-blob-rev');
      localStorageMock.setItem(
        TOKEN_STORAGE_KEY,
        JSON.stringify({
          accessToken: 'synthetic-tok-rev',
          expiresAtMs: Date.now() + 3600_000,
        }),
      );

      fetchMock.mockRejectedValueOnce(new Error('network down'));

      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');

      expect(() => svc.disconnect()).not.toThrow();

      expect(localStorageMock.getItem(REFRESH_BLOB_STORAGE_KEY)).toBeNull();
      expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toBeNull();
      expect(svc.isConnected()).toBe(false);
      expect(svc.getSyncState().status).toBe('disconnected');
      expect(mockOauth2.revoke).toHaveBeenCalledWith('synthetic-tok-rev');

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
        string,
        RequestInit,
      ];
      expect(calledUrl).toBe(`${AUTH_BASE_URL}/api/revoke`);
      expect(calledInit.method).toBe('POST');
      expect(calledInit.credentials).toBe('omit');
      expect(calledInit.headers).toEqual({
        'Content-Type': 'application/json',
      });
      expect(JSON.parse(calledInit.body as string)).toEqual({
        refresh_blob: 'synthetic-blob-rev',
      });
    });

    it('renews silently on cold start when access token expired and blob exists without disconnected/needs_reconnect flash, and renews proactively in background', async () => {
      vi.useFakeTimers();
      try {
        vi.stubEnv('VITE_CALENDAR_AUTH_URL', AUTH_BASE_URL);
        localStorageMock.setItem(REFRESH_BLOB_STORAGE_KEY, 'synthetic-blob-cold');
        localStorageMock.setItem(
          'ready_for_tuesday_gcal_meta_v1',
          JSON.stringify({
            has_connected_before: true,
            last_synced_at: '2026-12-20T08:00:00.000Z',
            write_calendar_id: 'sprint-cal',
            account_email: 'teacher@example.com',
            sync_tokens: {},
            cached_events_by_calendar: {},
            cached_ranges: {
              '2026-12-20..2026-12-21|primary': {
                fetched_at: '2026-12-20T08:00:00.000Z',
                events: [
                  {
                    id: 'gcal:primary:cached-1',
                    source: 'google_external',
                    title: 'אירוע מטמון',
                    start: '2026-12-20T09:00:00Z',
                    end: '2026-12-20T10:00:00Z',
                    calendar_id: 'primary',
                    is_locked: true,
                  },
                ],
              },
            },
          }),
        );

        const svc = new GoogleCalendarService();
        svc.setCustomClientId('123456-test.apps.googleusercontent.com');

        // Cold start shows cached synced state immediately without disconnected/needs_reconnect flash
        const observedStatuses: string[] = [svc.getSyncState().status];
        expect(svc.getSyncState().status).toBe('synced');
        expect(svc.getSyncState().is_using_cache).toBe(true);
        svc.subscribeSyncState((s) => observedStatuses.push(s.status));

        // 1st fetch: POST /api/refresh; 2nd fetch: Google Calendar events API
        fetchMock
          .mockResolvedValueOnce(
            makeJsonResponse(200, {
              access_token: 'synthetic-cold-renewed-1',
              expires_in: 3600,
              scope: GCAL_SCOPES,
            }),
          )
          .mockResolvedValueOnce(
            makeJsonResponse(200, {
              items: [
                {
                  id: 'fresh-1',
                  status: 'confirmed',
                  summary: 'שיעור רענן',
                  start: { dateTime: '2026-12-20T10:00:00Z' },
                  end: { dateTime: '2026-12-20T11:00:00Z' },
                },
              ],
            }),
          );

        const events = await svc.fetchEvents(
          '2026-12-20T00:00:00Z',
          '2026-12-21T00:00:00Z',
          ['primary'],
        );
        expect(events).toHaveLength(1);
        expect(events[0]?.title).toBe('שיעור רענן');
        expect(observedStatuses).not.toContain('disconnected');
        expect(observedStatuses).not.toContain('needs_reconnect');
        expect(mockOauth2.initTokenClient).not.toHaveBeenCalled();

        // Background proactive renewal at 55m succeeds via /api/refresh even if tab is hidden
        vi.stubGlobal('document', { visibilityState: 'hidden' });
        fetchMock.mockResolvedValueOnce(
          makeJsonResponse(200, {
            access_token: 'synthetic-bg-renewed-2',
            expires_in: 3600,
            scope: GCAL_SCOPES,
          }),
        );

        await vi.advanceTimersByTimeAsync(3600 * 1000 - PROACTIVE_RENEW_LEAD_MS);
        expect(localStorageMock.getItem(TOKEN_STORAGE_KEY)).toContain(
          'synthetic-bg-renewed-2',
        );
        expect(mockOauth2.initTokenClient).not.toHaveBeenCalled();

        svc.clearProactiveRenewal();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('week summary and sprint block status sync', () => {
    function makeSprint(overrides: Partial<WeeklySprint> = {}): WeeklySprint {
      return {
        id: 'sprint-sync-1',
        user_id: 'local-user',
        week_start_date: '2026-12-20',
        status: 'active',
        has_active_studio_project: false,
        anchor_task_id: null,
        motzash_completed_at: '2026-12-19T19:00:00.000Z',
        completed_at: null,
        ...overrides,
      };
    }

    function makeTask(overrides: Partial<Task> = {}): Task {
      return {
        id: 'task-sync-1',
        user_id: 'local-user',
        sprint_id: 'sprint-sync-1',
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
        scheduled_start: '2026-12-20T09:00:00',
        scheduled_end: '2026-12-20T10:00:00',
        google_event_id: null,
        created_at: '2026-12-19T18:00:00.000Z',
        updated_at: '2026-12-19T18:00:00.000Z',
        ...overrides,
      };
    }

    async function connectService(): Promise<GoogleCalendarService> {
      const svc = new GoogleCalendarService();
      svc.setCustomClientId('123456-test.apps.googleusercontent.com');
      mockOauth2.initTokenClient.mockImplementation(
        (config: {
          callback: (res: { access_token: string; expires_in: number }) => void;
        }) => ({
          requestAccessToken: () => {
            config.callback({ access_token: 'tok-summary', expires_in: 3600 });
          },
        }),
      );
      await svc.connect();
      return svc;
    }

    const calendarListResponse = () =>
      makeJsonResponse(200, {
        items: [
          { id: 'user@example.com', summary: 'Primary', primary: true },
          { id: 'sprint-cal-id', summary: SPRINT_CALENDAR_NAME },
        ],
      });

    it('returns null silently when disconnected and never previously connected', async () => {
      const svc = new GoogleCalendarService();
      const result = await svc.upsertWeekSummary(makeSprint(), [makeTask()]);
      expect(result).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('creates a new week summary event via POST when none exists and caches its event ID', async () => {
      const svc = await connectService();
      const sprint = makeSprint();
      const tasks = [makeTask()];

      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { items: [] }))
        .mockResolvedValueOnce(
          makeJsonResponse(200, { id: 'week-summary-ev-1' }),
        );

      const eventId = await svc.upsertWeekSummary(sprint, tasks);
      expect(eventId).toBe('week-summary-ev-1');
      expect(fetchMock).toHaveBeenCalledTimes(3);

      const searchUrl = new URL(fetchMock.mock.calls[1]![0] as string);
      expect(searchUrl.pathname).toContain('/calendars/sprint-cal-id/events');
      expect(searchUrl.searchParams.getAll('privateExtendedProperty')).toEqual([
        'rft_kind=week_summary',
        'rft_sprint_id=sprint-sync-1',
      ]);
      expect(searchUrl.searchParams.get('showDeleted')).toBe('false');

      const [postUrl, postInit] = fetchMock.mock.calls[2] as [
        string,
        RequestInit,
      ];
      expect(postUrl).toContain('/calendars/sprint-cal-id/events');
      expect(postInit.method).toBe('POST');
      const body = JSON.parse(postInit.body as string);
      expect(body.summary).toBe(WEEK_SUMMARY_EVENT_SUMMARY);
      expect(body.start).toEqual({ date: '2026-12-20' });
      expect(body.end).toEqual({ date: '2026-12-21' });
      expect(body.transparency).toBe('transparent');
      expect(body.extendedProperties).toEqual({
        private: {
          rft_kind: 'week_summary',
          rft_sprint_id: 'sprint-sync-1',
        },
      });

      const stored = JSON.parse(
        localStorageMock.getItem(WEEK_SUMMARY_EVENTS_STORAGE_KEY) ?? '{}',
      );
      expect(stored['sprint-sync-1']).toBe('week-summary-ev-1');
    });

    it('updates via PATCH directly without POST or search when event ID is stored in localStorage', async () => {
      localStorageMock.setItem(
        WEEK_SUMMARY_EVENTS_STORAGE_KEY,
        JSON.stringify({ 'sprint-sync-1': 'cached-ev-42' }),
      );
      const svc = await connectService();

      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'cached-ev-42' }));

      const eventId = await svc.upsertWeekSummary(makeSprint(), [makeTask()]);
      expect(eventId).toBe('cached-ev-42');
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const [patchUrl, patchInit] = fetchMock.mock.calls[1] as [
        string,
        RequestInit,
      ];
      expect(patchUrl).toContain('/calendars/sprint-cal-id/events/cached-ev-42');
      expect(patchInit.method).toBe('PATCH');
    });

    it('falls back to privateExtendedProperty search when stored ID returns 404 and PATCHes the first match without deleting others', async () => {
      localStorageMock.setItem(
        WEEK_SUMMARY_EVENTS_STORAGE_KEY,
        JSON.stringify({ 'sprint-sync-1': 'stale-ev-99' }),
      );
      const svc = await connectService();

      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(
          makeJsonResponse(404, { error: { message: 'Not Found' } }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(200, {
            items: [
              { id: 'found-first-ev', status: 'confirmed' },
              { id: 'found-second-ev', status: 'confirmed' },
            ],
          }),
        )
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'found-first-ev' }));

      const eventId = await svc.upsertWeekSummary(makeSprint(), [makeTask()]);
      expect(eventId).toBe('found-first-ev');
      expect(fetchMock).toHaveBeenCalledTimes(4);

      const methods = fetchMock.mock.calls.map(
        (c) => ((c[1] as RequestInit | undefined)?.method ?? 'GET'),
      );
      expect(methods).toEqual(['GET', 'PATCH', 'GET', 'PATCH']);
      expect(fetchMock.mock.calls[3]![0]).toContain('/events/found-first-ev');

      const stored = JSON.parse(
        localStorageMock.getItem(WEEK_SUMMARY_EVENTS_STORAGE_KEY) ?? '{}',
      );
      expect(stored['sprint-sync-1']).toBe('found-first-ev');
    });

    it('never creates duplicate events on repeated or concurrent calls for the same sprint', async () => {
      const svc = await connectService();
      const sprint = makeSprint();
      const tasks = [makeTask()];

      fetchMock
        // First call: calendarList -> search (empty) -> POST
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { items: [] }))
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'single-ev-id' }))
        // Second call (queued after first): calendarList -> PATCH cached ID
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'single-ev-id' }));

      const [firstId, secondId] = await Promise.all([
        svc.upsertWeekSummary(sprint, tasks),
        svc.upsertWeekSummary(sprint, tasks),
      ]);

      expect(firstId).toBe('single-ev-id');
      expect(secondId).toBe('single-ev-id');

      const postCalls = fetchMock.mock.calls.filter(
        (c) => (c[1] as RequestInit | undefined)?.method === 'POST',
      );
      const patchCalls = fetchMock.mock.calls.filter(
        (c) => (c[1] as RequestInit | undefined)?.method === 'PATCH',
      );
      expect(postCalls).toHaveLength(1);
      expect(patchCalls).toHaveLength(1);
      expect(patchCalls[0]![0]).toContain('/events/single-ev-id');
    });

    it('upsertSprintBlock includes rft_kind=sprint_block and status line in description', async () => {
      const svc = await connectService();
      const task = makeTask({ status: 'planned' });

      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'block-ev-1' }));

      const eventId = await svc.upsertSprintBlock(task);
      expect(eventId).toBe('block-ev-1');

      const [, postInit] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(postInit.method).toBe('POST');
      const body = JSON.parse(postInit.body as string);
      expect(body.description).toMatch(/^סטטוס: ⏳ פתוח\n/);
      expect(body.extendedProperties).toEqual({
        private: {
          rft_kind: 'sprint_block',
          readyForTuesdayTaskId: 'task-sync-1',
          hat: 'teaching',
          tier: 'must_this_week',
        },
      });
    });

    it('updateSprintBlockStatus patches description to ✅ בוצע with rft_kind and ignores 404/410 or missing event ID', async () => {
      const svc = await connectService();

      // Missing google_event_id -> silent no-op
      await svc.updateSprintBlockStatus(
        makeTask({ status: 'done', google_event_id: null }),
        'sprint-cal-id',
      );
      expect(fetchMock).not.toHaveBeenCalled();

      // Valid event ID -> PATCH with ✅ בוצע
      fetchMock.mockResolvedValueOnce(makeJsonResponse(200, { id: 'block-ev-1' }));
      await svc.updateSprintBlockStatus(
        makeTask({ status: 'done', google_event_id: 'block-ev-1' }),
        'sprint-cal-id',
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [patchUrl, patchInit] = fetchMock.mock.calls[0] as [
        string,
        RequestInit,
      ];
      expect(patchUrl).toContain('/calendars/sprint-cal-id/events/block-ev-1');
      expect(patchInit.method).toBe('PATCH');
      const body = JSON.parse(patchInit.body as string);
      expect(body.summary).toBe('בדיקת מבחנים');
      expect(body.description).toMatch(/^סטטוס: ✅ בוצע\n/);
      expect(body.extendedProperties).toEqual({
        private: {
          rft_kind: 'sprint_block',
          readyForTuesdayTaskId: 'task-sync-1',
          hat: 'teaching',
          tier: 'must_this_week',
        },
      });

      // 404 and 410 ignored silently
      fetchMock
        .mockResolvedValueOnce(
          makeJsonResponse(404, { error: { message: 'Not Found' } }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(410, { error: { message: 'Gone' } }),
        );
      await expect(
        svc.updateSprintBlockStatus(
          makeTask({ status: 'done', google_event_id: 'missing-404' }),
          'sprint-cal-id',
        ),
      ).resolves.toBeUndefined();
      await expect(
        svc.updateSprintBlockStatus(
          makeTask({ status: 'done', google_event_id: 'gone-410' }),
          'sprint-cal-id',
        ),
      ).resolves.toBeUndefined();
    });

    it('upsertSprintBlock refreshes an edited scheduled block via PATCH with updated title, description, status line, and unchanged hours, and recreates via POST on 404', async () => {
      const svc = await connectService();
      const scheduledStart = '2026-12-20T09:00:00.000Z';
      const scheduledEnd = '2026-12-20T10:30:00.000Z';
      const editedTask = makeTask({
        title: 'הכנת סקיצה לסטודיו',
        hat: 'studio',
        tier: 'buffer_next_week',
        done_definition: 'סקיצה ראשונית מאושרת',
        first_micro_step: 'פתיחת קובץ פיגמה',
        status: 'planned',
        scheduled_start: scheduledStart,
        scheduled_end: scheduledEnd,
        google_event_id: 'block-ev-existing',
      });

      // Case 1: PATCH updates existing block in place without changing hours
      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(
          makeJsonResponse(200, { id: 'block-ev-existing' }),
        );

      const patchedId = await svc.upsertSprintBlock(editedTask, 'sprint-cal-id');
      expect(patchedId).toBe('block-ev-existing');
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const [patchUrl, patchInit] = fetchMock.mock.calls[1] as [
        string,
        RequestInit,
      ];
      expect(patchUrl).toContain(
        '/calendars/sprint-cal-id/events/block-ev-existing',
      );
      expect(patchInit.method).toBe('PATCH');
      const patchBody = JSON.parse(patchInit.body as string);
      expect(patchBody.summary).toBe('הכנת סקיצה לסטודיו');
      expect(patchBody.description).toBe(
        [
          'סטטוס: ⏳ פתוח',
          'כובע: אולפן',
          'הגדרת סיום: סקיצה ראשונית מאושרת',
          'צעד ראשון: פתיחת קובץ פיגמה',
        ].join('\n'),
      );
      expect(patchBody.start.dateTime).toBe(scheduledStart);
      expect(patchBody.end.dateTime).toBe(scheduledEnd);
      expect(patchBody.extendedProperties).toEqual({
        private: {
          rft_kind: 'sprint_block',
          readyForTuesdayTaskId: 'task-sync-1',
          hat: 'studio',
          tier: 'buffer_next_week',
        },
      });

      // Case 2: 404 on PATCH falls back to POST and returns the new event ID
      fetchMock.mockClear();
      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(
          makeJsonResponse(404, { error: { message: 'Not Found' } }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(200, { id: 'block-ev-recreated' }),
        );

      const doneEditedTask = { ...editedTask, status: 'done' as const };
      const recreatedId = await svc.upsertSprintBlock(
        doneEditedTask,
        'sprint-cal-id',
      );
      expect(recreatedId).toBe('block-ev-recreated');
      expect(fetchMock).toHaveBeenCalledTimes(3);

      const methods = fetchMock.mock.calls.map(
        (c) => (c[1] as RequestInit | undefined)?.method ?? 'GET',
      );
      expect(methods).toEqual(['GET', 'PATCH', 'POST']);
      const [postUrl, postInit] = fetchMock.mock.calls[2] as [
        string,
        RequestInit,
      ];
      expect(postUrl).toMatch(/\/calendars\/sprint-cal-id\/events$/);
      const postBody = JSON.parse(postInit.body as string);
      expect(postBody.summary).toBe('הכנת סקיצה לסטודיו');
      expect(postBody.description).toMatch(/^סטטוס: ✅ בוצע\n/);
      expect(postBody.start.dateTime).toBe(scheduledStart);
      expect(postBody.end.dateTime).toBe(scheduledEnd);
    });

    it('includes explicit popup 5-minute reminders on upsertSprintBlock and updateSprintBlockStatus', async () => {
      const svc = await connectService();
      const task = makeTask({ status: 'planned' });

      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'block-rem-1' }));

      await svc.upsertSprintBlock(task, 'sprint-cal-id');
      const [, postInit] = fetchMock.mock.calls[1] as [string, RequestInit];
      const postBody = JSON.parse(postInit.body as string);
      expect(postBody.reminders).toEqual({
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 5 }],
      });

      fetchMock.mockClear();
      fetchMock.mockResolvedValueOnce(
        makeJsonResponse(200, { id: 'block-rem-1' }),
      );
      await svc.updateSprintBlockStatus(
        makeTask({ status: 'done', google_event_id: 'block-rem-1' }),
        'sprint-cal-id',
      );
      const [, patchInit] = fetchMock.mock.calls[0] as [string, RequestInit];
      const patchBody = JSON.parse(patchInit.body as string);
      expect(patchBody.reminders).toEqual({
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 5 }],
      });
    });

    it('upsertWeeklyReminders creates two recurring transparent reminder events on first run, updates via PATCH on second run without duplicates, falls back to search on 404, and removeWeeklyReminders deletes both', async () => {
      const svc = await connectService();
      // Sunday Dec 20, 2026 10:00 local time
      const fixedNow = new Date(2026, 11, 20, 10, 0, 0);

      // First run: calendarList -> search motzash (empty) -> POST -> search monday (empty) -> POST
      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { items: [] }))
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'rem-motzash-1' }))
        .mockResolvedValueOnce(makeJsonResponse(200, { items: [] }))
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'rem-monday-1' }));

      const firstIds = await svc.upsertWeeklyReminders(
        'sprint-cal-id',
        fixedNow,
      );
      expect(firstIds).toEqual({
        motzash_planning: 'rem-motzash-1',
        monday_wrapup: 'rem-monday-1',
      });

      const motzashPostBody = JSON.parse(
        (fetchMock.mock.calls[2]![1] as RequestInit).body as string,
      );
      expect(motzashPostBody.summary).toBe('תכנון שבועי – מוכן לשלישי');
      expect(motzashPostBody.recurrence).toEqual([
        'RRULE:FREQ=WEEKLY;BYDAY=SA',
      ]);
      expect(motzashPostBody.transparency).toBe('transparent');
      expect(motzashPostBody.reminders).toEqual({
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 0 }],
      });
      expect(motzashPostBody.extendedProperties).toEqual({
        private: {
          rft_kind: 'reminder',
          rft_reminder: 'motzash_planning',
        },
      });
      const motzashStart = new Date(motzashPostBody.start.dateTime);
      const motzashEnd = new Date(motzashPostBody.end.dateTime);
      expect(motzashStart.getDay()).toBe(6);
      expect(motzashStart.getHours()).toBe(20);
      expect(motzashStart.getMinutes()).toBe(0);
      expect(motzashEnd.getTime() - motzashStart.getTime()).toBe(15 * 60_000);

      const mondayPostBody = JSON.parse(
        (fetchMock.mock.calls[4]![1] as RequestInit).body as string,
      );
      expect(mondayPostBody.summary).toBe('סיכום ספרינט – מוכן לשלישי');
      expect(mondayPostBody.recurrence).toEqual([
        'RRULE:FREQ=WEEKLY;BYDAY=MO',
      ]);
      expect(mondayPostBody.transparency).toBe('transparent');
      expect(mondayPostBody.reminders).toEqual({
        useDefault: false,
        overrides: [{ method: 'popup', minutes: 0 }],
      });
      expect(mondayPostBody.extendedProperties).toEqual({
        private: {
          rft_kind: 'reminder',
          rft_reminder: 'monday_wrapup',
        },
      });
      const mondayStart = new Date(mondayPostBody.start.dateTime);
      expect(mondayStart.getDay()).toBe(1);
      expect(mondayStart.getHours()).toBe(20);
      expect(mondayStart.getMinutes()).toBe(0);

      // Verify IDs persisted to dedicated localStorage key
      expect(
        JSON.parse(
          window.localStorage.getItem(WEEKLY_REMINDER_EVENTS_STORAGE_KEY)!,
        ),
      ).toEqual({
        motzash_planning: 'rem-motzash-1',
        monday_wrapup: 'rem-monday-1',
      });

      // Second run: updates in-place via PATCH without POST
      fetchMock.mockClear();
      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'rem-motzash-1' }))
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'rem-monday-1' }));

      const secondIds = await svc.upsertWeeklyReminders(
        'sprint-cal-id',
        fixedNow,
      );
      expect(secondIds).toEqual({
        motzash_planning: 'rem-motzash-1',
        monday_wrapup: 'rem-monday-1',
      });
      const secondMethods = fetchMock.mock.calls.map(
        (c) => (c[1] as RequestInit | undefined)?.method ?? 'GET',
      );
      expect(secondMethods).toEqual(['GET', 'PATCH', 'PATCH']);

      // Fallback on 404: PATCH 404 -> search by extendedProperties -> PATCH found event
      fetchMock.mockClear();
      fetchMock
        .mockResolvedValueOnce(calendarListResponse())
        // motzash: cached PATCH 404 -> search finds remote event -> PATCH it
        .mockResolvedValueOnce(
          makeJsonResponse(404, { error: { message: 'Not Found' } }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(200, {
            items: [{ id: 'rem-motzash-remote', status: 'confirmed' }],
          }),
        )
        .mockResolvedValueOnce(
          makeJsonResponse(200, { id: 'rem-motzash-remote' }),
        )
        // monday: cached PATCH succeeds
        .mockResolvedValueOnce(makeJsonResponse(200, { id: 'rem-monday-1' }));

      const recoveredIds = await svc.upsertWeeklyReminders(
        'sprint-cal-id',
        fixedNow,
      );
      expect(recoveredIds).toEqual({
        motzash_planning: 'rem-motzash-remote',
        monday_wrapup: 'rem-monday-1',
      });
      const searchUrl = new URL(fetchMock.mock.calls[2]![0] as string);
      expect(searchUrl.searchParams.getAll('privateExtendedProperty')).toEqual([
        'rft_kind=reminder',
        'rft_reminder=motzash_planning',
      ]);

      // Remove deletes both events (ignoring 404/410) and clears storage
      fetchMock.mockClear();
      fetchMock
        .mockResolvedValueOnce(makeJsonResponse(204, {}))
        .mockResolvedValueOnce(
          makeJsonResponse(410, { error: { message: 'Gone' } }),
        );

      await expect(
        svc.removeWeeklyReminders('sprint-cal-id'),
      ).resolves.toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect((fetchMock.mock.calls[0]![1] as RequestInit).method).toBe(
        'DELETE',
      );
      expect(fetchMock.mock.calls[0]![0]).toContain('/events/rem-motzash-remote');
      expect((fetchMock.mock.calls[1]![1] as RequestInit).method).toBe(
        'DELETE',
      );
      expect(fetchMock.mock.calls[1]![0]).toContain('/events/rem-monday-1');
      expect(
        window.localStorage.getItem(WEEKLY_REMINDER_EVENTS_STORAGE_KEY),
      ).toBeNull();
    });

    it('skips rft_kind=reminder events when reading external events from Google Calendar', async () => {
      const svc = await connectService();

      fetchMock.mockResolvedValueOnce(
        makeJsonResponse(200, {
          items: [
            {
              id: 'ext-meeting-1',
              status: 'confirmed',
              summary: 'ישיבת צוות',
              start: { dateTime: '2026-12-20T10:00:00Z' },
              end: { dateTime: '2026-12-20T11:00:00Z' },
            },
            {
              id: 'rft-reminder-1',
              status: 'confirmed',
              summary: 'תכנון שבועי – מוכן לשלישי',
              start: { dateTime: '2026-12-19T18:00:00Z' },
              end: { dateTime: '2026-12-19T18:15:00Z' },
              extendedProperties: {
                private: {
                  rft_kind: 'reminder',
                  rft_reminder: 'motzash_planning',
                },
              },
            },
          ],
        }),
      );

      const events = await svc.fetchEvents(
        '2026-12-19T00:00:00Z',
        '2026-12-26T23:59:59Z',
        ['primary'],
      );
      expect(events).toHaveLength(1);
      expect(events[0]?.title).toBe('ישיבת צוות');
    });
  });
});
