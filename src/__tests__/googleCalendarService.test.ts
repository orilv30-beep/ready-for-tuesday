import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cloneDefaultNightGuardSettings } from '../lib/constants';
import {
  GCAL_SCOPES,
  GoogleCalendarService,
  isValidGoogleClientId,
  LEGACY_TOKEN_SESSION_KEY,
  PROACTIVE_RENEW_LEAD_MS,
  RENEW_THROTTLE_MS,
  RENEW_WINDOW_MS,
  shouldRenewToken,
  TOKEN_STORAGE_KEY,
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

  it('includes calendar.app.created, calendar.events, and calendarlist.readonly scopes', () => {
    const scopes = GCAL_SCOPES.split(/\s+/);
    expect(scopes).toContain(
      'https://www.googleapis.com/auth/calendar.app.created',
    );
    expect(scopes).toContain('https://www.googleapis.com/auth/calendar.events');
    expect(scopes).toContain(
      'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
    );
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
});
