import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelPush,
  getPushPermissionState,
  isPushSupported,
  schedulePush,
  sendTestPush,
  subscribeToPush,
  unsubscribeFromPush,
  urlBase64ToUint8Array,
} from '../lib/pushClient';

const SAMPLE_VAPID_PUB =
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const SAMPLE_ENDPOINT = 'https://web.push.apple.com/QBS_client_test';

function createMockSubscription() {
  const unsubscribe = vi.fn().mockResolvedValue(true);
  return {
    endpoint: SAMPLE_ENDPOINT,
    unsubscribe,
    toJSON: () => ({
      endpoint: SAMPLE_ENDPOINT,
      keys: {
        p256dh: SAMPLE_VAPID_PUB,
        auth: 'BTBZMqHH6r4Tts7J_aSIgg',
      },
    }),
  } as unknown as PushSubscription;
}

function stubPushEnvironment(options: {
  permission?: NotificationPermission;
  requestPermissionResult?: NotificationPermission;
  existingSubscription?: PushSubscription | null;
  newSubscription?: PushSubscription;
}) {
  let currentPermission: NotificationPermission =
    options.permission ?? 'default';

  const NotificationMock = {
    get permission() {
      return currentPermission;
    },
    requestPermission: vi.fn(async () => {
      currentPermission = options.requestPermissionResult ?? 'granted';
      return currentPermission;
    }),
  };

  let storedSubscription: PushSubscription | null =
    options.existingSubscription ?? null;

  const pushManager = {
    getSubscription: vi.fn(async () => storedSubscription),
    subscribe: vi.fn(async () => {
      storedSubscription = options.newSubscription ?? createMockSubscription();
      return storedSubscription;
    }),
  };

  const registration = { pushManager };

  vi.stubGlobal('window', {
    Notification: NotificationMock,
    PushManager: class {},
  });
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: vi.fn(async () => registration),
      ready: Promise.resolve(registration),
    },
  });

  return { NotificationMock, pushManager };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('pushClient', () => {
  it('converts base64url VAPID public keys accurately via urlBase64ToUint8Array', () => {
    const bytes = urlBase64ToUint8Array(SAMPLE_VAPID_PUB);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.byteLength).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });

  it('reports unsupported cleanly when browser APIs are absent', async () => {
    expect(isPushSupported()).toBe(false);
    expect(getPushPermissionState()).toBe('unsupported');

    const res = await subscribeToPush({ workerUrl: 'https://rft-push.example' });
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('skips schedule/cancel and returns helpful error on subscribe when workerUrl is empty', async () => {
    stubPushEnvironment({
      permission: 'granted',
      existingSubscription: createMockSubscription(),
    });
    const fetchMock = vi.fn();

    const subRes = await subscribeToPush({
      workerUrl: '',
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(subRes.ok).toBe(false);
    expect(subRes.error).toContain('עדיין לא הופעל');

    const schedRes = await schedulePush(
      {
        jobKey: 'focus:1',
        fireAtMs: Date.now() + 60_000,
        title: 'זמן הפוקוס הסתיים!',
        body: 'משימה',
        tag: 'rft-focus-done-1',
        url: './',
      },
      { workerUrl: '', fetchFn: fetchMock as unknown as typeof fetch },
    );
    expect(schedRes).toEqual({ ok: false, skipped: true });

    const cancelRes = await cancelPush('focus:1', {
      workerUrl: '',
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(cancelRes).toEqual({ ok: false, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('subscribes, schedules, sends test push, cancels, and unsubscribes using mocked fetch', async () => {
    const mockSub = createMockSubscription();
    const { NotificationMock, pushManager } = stubPushEnvironment({
      permission: 'default',
      requestPermissionResult: 'granted',
      existingSubscription: null,
      newSubscription: mockSub,
    });

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = typeof url === 'string' ? url : url.toString();
      if (target.endsWith('/config')) {
        return new Response(JSON.stringify({ publicKey: SAMPLE_VAPID_PUB }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (target.endsWith('/schedule')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(body.subscription).toBeTruthy();
        expect(body.jobKey).toBeTruthy();
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (target.endsWith('/cancel')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        expect(body).toEqual({
          endpoint: SAMPLE_ENDPOINT,
          jobKey: 'focus:sess-1',
        });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    const opts = {
      workerUrl: 'https://rft-push.example/',
      fetchFn: fetchMock as unknown as typeof fetch,
    };

    expect(isPushSupported()).toBe(true);
    expect(getPushPermissionState()).toBe('default');

    const subResult = await subscribeToPush(opts);
    expect(subResult.ok).toBe(true);
    expect(NotificationMock.requestPermission).toHaveBeenCalledTimes(1);
    expect(pushManager.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(SAMPLE_VAPID_PUB),
    });

    const schedResult = await schedulePush(
      {
        jobKey: 'focus:sess-1',
        fireAtMs: Date.now() + 120_000,
        title: 'זמן הפוקוס הסתיים!',
        body: 'הכנת מערך שיעור',
        tag: 'rft-focus-done-sess-1',
        url: './',
      },
      opts,
    );
    expect(schedResult).toEqual({ ok: true });

    const testResult = await sendTestPush(opts);
    expect(testResult).toEqual({ ok: true });

    const cancelResult = await cancelPush('focus:sess-1', opts);
    expect(cancelResult).toEqual({ ok: true });

    const unsubResult = await unsubscribeFromPush();
    expect(unsubResult).toEqual({ ok: true });
    expect(mockSub.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('handles network failures gracefully without throwing', async () => {
    stubPushEnvironment({
      permission: 'granted',
      existingSubscription: createMockSubscription(),
    });
    const failingFetch = vi.fn().mockRejectedValue(new Error('Network down'));

    const res = await schedulePush(
      {
        jobKey: 'focus:net-fail',
        fireAtMs: Date.now() + 60_000,
        title: 'זמן הפוקוס הסתיים!',
        body: 'משימה',
        tag: 'rft-focus-done-net-fail',
        url: './',
      },
      {
        workerUrl: 'https://rft-push.example',
        fetchFn: failingFetch as unknown as typeof fetch,
      },
    );
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });
});
