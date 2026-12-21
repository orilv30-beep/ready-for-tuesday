import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  handleFetch,
  isAllowedPushEndpoint,
  processDueJobs,
} from '../src/index';
import type {
  KVNamespace,
  KVNamespaceListOptions,
  KVNamespaceListResult,
  PushWorkerEnv,
} from '../src/types';
import { bytesToBase64Url } from '../src/webpush';

const ALLOWED_ORIGIN = 'https://orilv30-beep.github.io';
const FOREIGN_ORIGIN = 'https://evil.example';
const SAMPLE_UA_PUBLIC =
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const SAMPLE_AUTH = 'BTBZMqHH6r4Tts7J_aSIgg';
const SAMPLE_ENDPOINT = 'https://web.push.apple.com/QBS_test_subscription_1';

function createMemoryKV(pageSize = 1000): KVNamespace & {
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string): Promise<string | null> {
      return store.get(key) ?? null;
    },
    async put(key: string, value: string): Promise<void> {
      store.set(key, value);
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
    async list(options?: KVNamespaceListOptions): Promise<KVNamespaceListResult> {
      const prefix = options?.prefix ?? '';
      const limit = Math.min(options?.limit ?? pageSize, pageSize);
      const afterKey = options?.cursor;
      const sorted = Array.from(store.keys())
        .filter((k) => k.startsWith(prefix) && (!afterKey || k > afterKey))
        .sort();
      const slice = sorted.slice(0, limit);
      const list_complete = sorted.length <= limit;
      const lastKey = slice[slice.length - 1];
      return {
        keys: slice.map((name) => ({ name })),
        list_complete,
        cursor: list_complete ? undefined : lastKey,
      };
    },
  };
}

let testVapidPublicKey = '';
let testVapidPrivateKey = '';

beforeAll(async () => {
  const keyPair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const rawPub = new Uint8Array(
    await crypto.subtle.exportKey('raw', keyPair.publicKey),
  );
  const privJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  testVapidPublicKey = bytesToBase64Url(rawPub);
  testVapidPrivateKey = privJwk.d!;
});

function createEnv(kv = createMemoryKV()): {
  env: PushWorkerEnv;
  kv: ReturnType<typeof createMemoryKV>;
} {
  return {
    kv,
    env: {
      VAPID_PUBLIC_KEY: testVapidPublicKey,
      VAPID_PRIVATE_KEY: testVapidPrivateKey,
      VAPID_SUBJECT: 'mailto:test@example.com',
      ALLOWED_ORIGINS: `${ALLOWED_ORIGIN},http://localhost:5173`,
      PUSH_JOBS: kv,
    },
  };
}

function makeScheduleBody(overrides: Record<string, unknown> = {}) {
  return {
    subscription: {
      endpoint: SAMPLE_ENDPOINT,
      keys: {
        p256dh: SAMPLE_UA_PUBLIC,
        auth: SAMPLE_AUTH,
      },
    },
    jobKey: 'focus:session-1',
    fireAtMs: 1_760_000_600_000,
    title: 'זמן הפוקוס הסתיים!',
    body: 'הכנת שיעור לכיתה ח',
    tag: 'rft-focus-done-session-1',
    url: './',
    ...overrides,
  };
}

describe('push-worker HTTP endpoints, validation, and CORS', () => {
  const BASE_NOW = 1_760_000_000_000;

  it('enforces strict CORS on preflight, allowed origin, and foreign origin', async () => {
    const { env } = createEnv();

    const preflightOk = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'OPTIONS',
        headers: { Origin: ALLOWED_ORIGIN },
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(preflightOk.status).toBe(204);
    expect(preflightOk.headers.get('Access-Control-Allow-Origin')).toBe(
      ALLOWED_ORIGIN,
    );
    expect(preflightOk.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    expect(preflightOk.headers.get('Cache-Control')).toBe('no-store');

    const preflightDenied = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'OPTIONS',
        headers: { Origin: FOREIGN_ORIGIN },
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(preflightDenied.status).toBe(403);
    expect(preflightDenied.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const foreignConfig = await handleFetch(
      new Request('https://rft-push.example/config', {
        method: 'GET',
        headers: { Origin: FOREIGN_ORIGIN },
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(foreignConfig.status).toBe(403);
    expect(foreignConfig.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const allowedConfig = await handleFetch(
      new Request('https://rft-push.example/config', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN },
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(allowedConfig.status).toBe(200);
    expect(allowedConfig.headers.get('Access-Control-Allow-Origin')).toBe(
      ALLOWED_ORIGIN,
    );
    expect(allowedConfig.headers.get('Cache-Control')).toBe('no-store');
    expect(await allowedConfig.json()).toEqual({
      publicKey: testVapidPublicKey,
    });
  });

  it('validates push endpoint allowlist accurately', () => {
    expect(isAllowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://api.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/123')).toBe(true);
    expect(
      isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc'),
    ).toBe(true);
    expect(
      isAllowedPushEndpoint('https://wns2-bl2p.notify.windows.com/?token=abc'),
    ).toBe(true);

    expect(isAllowedPushEndpoint('http://web.push.apple.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://evil.example/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://push.apple.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://notpush.apple.com/abc')).toBe(false);
    expect(isAllowedPushEndpoint('https://user:pass@fcm.googleapis.com/x')).toBe(false);
  });

  it('rejects invalid /schedule payloads, out-of-range fireAtMs, and enforces the 10-job cap', async () => {
    const { env } = createEnv();

    // Missing title
    const missingField = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(makeScheduleBody({ title: '' })),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(missingField.status).toBe(400);

    // Disallowed endpoint
    const badEndpoint = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          makeScheduleBody({
            subscription: {
              endpoint: 'https://evil.example/push',
              keys: { p256dh: SAMPLE_UA_PUBLIC, auth: SAMPLE_AUTH },
            },
          }),
        ),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(badEndpoint.status).toBe(400);

    // fireAtMs too old (< now - 60s)
    const tooPast = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(makeScheduleBody({ fireAtMs: BASE_NOW - 120_000 })),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(tooPast.status).toBe(400);

    // fireAtMs too far (> now + 36h)
    const tooFar = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          makeScheduleBody({ fireAtMs: BASE_NOW + 37 * 3600_000 }),
        ),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(tooFar.status).toBe(400);

    // Absolute URL rejected
    const badUrl = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          makeScheduleBody({ url: 'https://evil.example/phish' }),
        ),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(badUrl.status).toBe(400);

    // Schedule 10 distinct jobs — all succeed
    for (let i = 1; i <= 10; i += 1) {
      const res = await handleFetch(
        new Request('https://rft-push.example/schedule', {
          method: 'POST',
          headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
          body: JSON.stringify(
            makeScheduleBody({
              jobKey: `focus:job-${i}`,
              fireAtMs: BASE_NOW + i * 60_000,
            }),
          ),
        }),
        env,
        { nowMs: BASE_NOW },
      );
      expect(res.status).toBe(200);
    }

    // 11th distinct job is rejected
    const eleventh = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          makeScheduleBody({
            jobKey: 'focus:job-11',
            fireAtMs: BASE_NOW + 11 * 60_000,
          }),
        ),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(eleventh.status).toBe(429);

    // Replacing an existing jobKey still succeeds even when at cap
    const replaceExisting = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(
          makeScheduleBody({
            jobKey: 'focus:job-1',
            fireAtMs: BASE_NOW + 900_000,
          }),
        ),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(replaceExisting.status).toBe(200);
  });

  it('cancels scheduled jobs idempotently and removes both KV keys', async () => {
    const { env, kv } = createEnv();

    const schedRes = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(makeScheduleBody({ fireAtMs: BASE_NOW + 300_000 })),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(schedRes.status).toBe(200);
    expect(kv.store.size).toBe(2);

    const cancel1 = await handleFetch(
      new Request('https://rft-push.example/cancel', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: SAMPLE_ENDPOINT,
          jobKey: 'focus:session-1',
        }),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(cancel1.status).toBe(200);
    expect(await cancel1.json()).toEqual({ ok: true });
    expect(kv.store.size).toBe(0);

    // Idempotent second cancel
    const cancel2 = await handleFetch(
      new Request('https://rft-push.example/cancel', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: SAMPLE_ENDPOINT,
          jobKey: 'focus:session-1',
        }),
      }),
      env,
      { nowMs: BASE_NOW },
    );
    expect(cancel2.status).toBe(200);
    expect(await cancel2.json()).toEqual({ ok: true });
  });
});

describe('push-worker scheduled() cron processing', () => {
  const BASE_NOW = 1_760_000_000_000;

  async function scheduleViaHttp(
    env: PushWorkerEnv,
    body: Record<string, unknown>,
    nowMs = BASE_NOW,
  ) {
    const res = await handleFetch(
      new Request('https://rft-push.example/schedule', {
        method: 'POST',
        headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
      env,
      { nowMs },
    );
    expect(res.status).toBe(200);
  }

  it('sends only due jobs (<= now+30s), deletes on 2xx and 410, retries 503 up to 3 times, drops stale jobs, and replaces rescheduled jobKeys', async () => {
    const kv = createMemoryKV(2); // small page size to exercise KV pagination
    const { env } = createEnv(kv);

    // 1. Due job -> will return 201 (deleted)
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:due-201',
        fireAtMs: BASE_NOW + 15_000,
      }),
    );

    // 2. Due job -> will return 410 Gone (deleted)
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:due-410',
        fireAtMs: BASE_NOW + 20_000,
        subscription: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/gone',
          keys: { p256dh: SAMPLE_UA_PUBLIC, auth: SAMPLE_AUTH },
        },
      }),
    );

    // 3. Due job -> will return 503 (retried up to 3 attempts)
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:due-503',
        fireAtMs: BASE_NOW + 25_000,
        subscription: {
          endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/retry',
          keys: { p256dh: SAMPLE_UA_PUBLIC, auth: SAMPLE_AUTH },
        },
      }),
    );

    // 4. Future job (5 minutes out) -> must NOT be sent yet
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:future',
        fireAtMs: BASE_NOW + 5 * 60_000,
      }),
    );

    // 5. Rescheduled job: first at BASE_NOW + 10s, then moved to BASE_NOW + 10min
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:rescheduled',
        fireAtMs: BASE_NOW + 10_000,
      }),
    );
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:rescheduled',
        fireAtMs: BASE_NOW + 10 * 60_000,
      }),
    );

    // 6. Stale job (> 10 minutes past fireAtMs when cron runs at BASE_NOW + 12min? Wait: schedule earlier!)
    await scheduleViaHttp(
      env,
      makeScheduleBody({
        jobKey: 'focus:stale',
        fireAtMs: BASE_NOW - 11 * 60_000,
      }),
      BASE_NOW - 11 * 60_000,
    );

    const calledEndpoints: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledEndpoints.push(url);
      const headers = new Headers(init?.headers);
      expect(headers.get('Content-Encoding')).toBe('aes128gcm');
      expect(headers.get('Content-Type')).toBe('application/octet-stream');
      expect(headers.get('Authorization')).toMatch(/^vapid t=.+, k=.+$/);
      expect(headers.get('TTL')).toBe('3600');
      expect(headers.get('Urgency')).toBe('high');

      if (url.includes('gone')) {
        return new Response(null, { status: 410 });
      }
      if (url.includes('retry')) {
        return new Response(null, { status: 503 });
      }
      return new Response(null, { status: 201 });
    });

    // Run 1 at BASE_NOW
    const run1 = await processDueJobs(env, {
      nowMs: BASE_NOW,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(run1).toEqual({
      processed: 3,
      sent: 1,
      retried: 1,
      dropped: 2, // 1 stale + 1 410
    });
    expect(calledEndpoints).toEqual([
      SAMPLE_ENDPOINT,
      'https://fcm.googleapis.com/fcm/send/gone',
      'https://updates.push.services.mozilla.com/wpush/v2/retry',
    ]);

    // Verify stale, 201, 410 are gone; 503, future, rescheduled remain (3 jobs = 6 keys)
    expect(kv.store.size).toBe(6);

    // Run 2 (1 minute later): 503 retried (attempt 2)
    const run2 = await processDueJobs(env, {
      nowMs: BASE_NOW + 60_000,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(run2).toEqual({ processed: 1, sent: 0, retried: 1, dropped: 0 });
    expect(kv.store.size).toBe(6);

    // Run 3 (2 minutes later): 503 reaches 3rd attempt -> dropped
    const run3 = await processDueJobs(env, {
      nowMs: BASE_NOW + 120_000,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(run3).toEqual({ processed: 1, sent: 0, retried: 0, dropped: 1 });
    // Only future + rescheduled remain (4 keys)
    expect(kv.store.size).toBe(4);
  });

  it('caps processed jobs per cron run and continues remaining jobs on the next run', async () => {
    const { env, kv } = createEnv();

    for (let i = 1; i <= 4; i += 1) {
      await scheduleViaHttp(
        env,
        makeScheduleBody({
          jobKey: `focus:batch-${i}`,
          fireAtMs: BASE_NOW + i * 1000,
        }),
      );
    }

    const fetchMock = vi.fn(async () => new Response(null, { status: 201 }));

    const run1 = await processDueJobs(env, {
      nowMs: BASE_NOW,
      maxJobs: 2,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(run1).toEqual({ processed: 2, sent: 2, retried: 0, dropped: 0 });
    expect(kv.store.size).toBe(4); // 2 remaining jobs = 4 keys

    const run2 = await processDueJobs(env, {
      nowMs: BASE_NOW,
      maxJobs: 2,
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(run2).toEqual({ processed: 2, sent: 2, retried: 0, dropped: 0 });
    expect(kv.store.size).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
