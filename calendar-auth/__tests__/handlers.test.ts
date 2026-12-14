import { afterEach, describe, expect, it, vi } from 'vitest';
import { decryptRefreshToken, encryptRefreshToken } from '../lib/crypto';
import { createHandlers, type EnvMap, type FetchLike } from '../lib/handlers';
import * as exchangeApi from '../api/exchange';
import * as refreshApi from '../api/refresh';
import * as revokeApi from '../api/revoke';

const SYNTHETIC_KEY = Buffer.alloc(32, 0x42).toString('base64');
const SYNTHETIC_CLIENT_ID = 'synthetic-client-id.apps.googleusercontent.com';
const SYNTHETIC_CLIENT_SECRET = 'synthetic-client-secret-value';
const SYNTHETIC_CODE = 'synthetic-auth-code-xyz';
const SYNTHETIC_REFRESH_TOKEN = 'synthetic-refresh-token-abc123';
const SYNTHETIC_ID_TOKEN = 'synthetic.jwt.idtoken';

const ALLOWED_ORIGIN_PROD = 'https://orilv30-beep.github.io';
const ALLOWED_ORIGIN_LOCAL = 'http://localhost:5173';

function makeEnv(overrides: EnvMap = {}): EnvMap {
  return {
    GOOGLE_CLIENT_ID: SYNTHETIC_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: SYNTHETIC_CLIENT_SECRET,
    REFRESH_ENC_KEY: SYNTHETIC_KEY,
    ...overrides,
  };
}

function makeJsonRequest(
  path: string,
  body: unknown,
  options: {
    origin?: string | null;
    method?: string;
    contentType?: string | null;
    rawBody?: string;
    extraHeaders?: Record<string, string>;
  } = {},
): Request {
  const headers = new Headers(options.extraHeaders);
  if (options.origin !== null) {
    headers.set('Origin', options.origin ?? ALLOWED_ORIGIN_PROD);
  }
  if (options.contentType !== null) {
    headers.set('Content-Type', options.contentType ?? 'application/json');
  }

  const method = options.method ?? 'POST';
  const init: RequestInit = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = options.rawBody ?? JSON.stringify(body);
  }
  return new Request(`https://rft-calendar-auth.vercel.app${path}`, init);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('calendar-auth CORS and request validation', () => {
  it('returns 204 with strict CORS headers on preflight for allowed origins', async () => {
    const fetchMock = vi.fn<FetchLike>();
    const handlers = createHandlers(makeEnv(), fetchMock);

    for (const origin of [ALLOWED_ORIGIN_PROD, ALLOWED_ORIGIN_LOCAL]) {
      const req = new Request('https://rft-calendar-auth.vercel.app/api/exchange', {
        method: 'OPTIONS',
        headers: { Origin: origin },
      });
      const res = await handlers.handlePreflight(req);

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin);
      expect(res.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
      expect(res.headers.get('Access-Control-Allow-Methods')).toBe('POST, OPTIONS');
      expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
      expect(res.headers.get('Access-Control-Max-Age')).toBeTruthy();
      expect(res.headers.get('Vary')).toBe('Origin');
      expect(res.headers.get('Access-Control-Allow-Credentials')).toBeNull();
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects foreign, missing, and lookalike origins with 403 without CORS headers and never calls Google', async () => {
    const fetchMock = vi.fn<FetchLike>();
    const handlers = createHandlers(makeEnv(), fetchMock);
    const blob = await encryptRefreshToken(
      SYNTHETIC_REFRESH_TOKEN,
      SYNTHETIC_KEY,
      SYNTHETIC_CLIENT_ID,
    );

    const disallowedOrigins: Array<string | null> = [
      null,
      '',
      'https://evil.example',
      'https://orilv30-beep.github.io.evil.com',
      'http://orilv30-beep.github.io',
      'https://orilv30-beep.github.io/',
      'http://localhost:5174',
    ];

    for (const origin of disallowedOrigins) {
      // Preflight
      const optHeaders = new Headers();
      if (origin !== null) {
        optHeaders.set('Origin', origin);
      }
      const optRes = await handlers.handlePreflight(
        new Request('https://rft-calendar-auth.vercel.app/api/exchange', {
          method: 'OPTIONS',
          headers: optHeaders,
        }),
      );
      expect(optRes.status).toBe(403);
      expect(await optRes.json()).toEqual({ error: 'origin_not_allowed' });
      expect(optRes.headers.get('Access-Control-Allow-Origin')).toBeNull();
      expect(optRes.headers.get('Access-Control-Allow-Methods')).toBeNull();

      // POST exchange / refresh / revoke
      for (const [fn, path, payload] of [
        [handlers.exchange, '/api/exchange', { code: SYNTHETIC_CODE }],
        [handlers.refresh, '/api/refresh', { refresh_blob: blob }],
        [handlers.revoke, '/api/revoke', { refresh_blob: blob }],
      ] as const) {
        const res = await fn(makeJsonRequest(path, payload, { origin }));
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: 'origin_not_allowed' });
        expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
        expect(res.headers.get('Cache-Control')).toBe('no-store');
      }
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects unsupported HTTP methods with 405', async () => {
    const fetchMock = vi.fn<FetchLike>();
    const handlers = createHandlers(makeEnv(), fetchMock);

    const res = await handlers.exchange(
      makeJsonRequest('/api/exchange', undefined, { method: 'GET' }),
    );
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST, OPTIONS');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects payloads larger than 8KB with 413', async () => {
    const fetchMock = vi.fn<FetchLike>();
    const handlers = createHandlers(makeEnv(), fetchMock);

    const oversized = JSON.stringify({ code: 'a'.repeat(9000) });
    const res = await handlers.exchange(
      makeJsonRequest('/api/exchange', undefined, { rawBody: oversized }),
    );
    expect(res.status).toBe(413);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON, non-JSON content-type, and invalid fields with 400 bad_request', async () => {
    const fetchMock = vi.fn<FetchLike>();
    const handlers = createHandlers(makeEnv(), fetchMock);

    const brokenJsonRes = await handlers.exchange(
      makeJsonRequest('/api/exchange', undefined, { rawBody: '{not valid json' }),
    );
    expect(brokenJsonRes.status).toBe(400);
    expect(await brokenJsonRes.json()).toEqual({ error: 'bad_request' });

    const wrongCtRes = await handlers.exchange(
      makeJsonRequest('/api/exchange', { code: SYNTHETIC_CODE }, { contentType: 'text/plain' }),
    );
    expect(wrongCtRes.status).toBe(400);
    expect(await wrongCtRes.json()).toEqual({ error: 'bad_request' });

    const missingFieldRes = await handlers.exchange(
      makeJsonRequest('/api/exchange', { code: '   ' }),
    );
    expect(missingFieldRes.status).toBe(400);
    expect(await missingFieldRes.json()).toEqual({ error: 'bad_request' });

    const tooLongCodeRes = await handlers.exchange(
      makeJsonRequest('/api/exchange', { code: 'x'.repeat(2500) }),
    );
    expect(tooLongCodeRes.status).toBe(400);
    expect(await tooLongCodeRes.json()).toEqual({ error: 'bad_request' });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 500 server_not_configured without leaking variable names when env is missing', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn<FetchLike>();

    const brokenEnvs: EnvMap[] = [
      makeEnv({ GOOGLE_CLIENT_ID: undefined }),
      makeEnv({ GOOGLE_CLIENT_SECRET: '' }),
      makeEnv({ REFRESH_ENC_KEY: undefined }),
      makeEnv({ REFRESH_ENC_KEY: 'too-short' }),
    ];

    for (const env of brokenEnvs) {
      const handlers = createHandlers(env, fetchMock);
      const res = await handlers.exchange(
        makeJsonRequest('/api/exchange', { code: SYNTHETIC_CODE }),
      );
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(JSON.parse(text)).toEqual({ error: 'server_not_configured' });
      expect(text).not.toContain('GOOGLE_CLIENT');
      expect(text).not.toContain('REFRESH_ENC_KEY');
      expect(text).not.toContain(SYNTHETIC_CLIENT_SECRET);
      expect(text).not.toContain(SYNTHETIC_KEY);
    }

    expect(fetchMock).not.toHaveBeenCalled();
    for (const call of errSpy.mock.calls) {
      expect(call.join(' ')).not.toContain(SYNTHETIC_CLIENT_SECRET);
      expect(call.join(' ')).not.toContain(SYNTHETIC_KEY);
    }
  });
});

describe('calendar-auth exchange / refresh / revoke handlers', () => {
  it('exchange succeeds, sends postmessage + client_secret, encrypts refresh_token, and strips raw tokens', async () => {
    const fetchMock = vi.fn<FetchLike>(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'synthetic-access-token-1',
          expires_in: 3600,
          scope: 'https://www.googleapis.com/auth/calendar.events',
          token_type: 'Bearer',
          refresh_token: SYNTHETIC_REFRESH_TOKEN,
          id_token: SYNTHETIC_ID_TOKEN,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const handlers = createHandlers(makeEnv(), fetchMock);
    const res = await handlers.exchange(
      makeJsonRequest('/api/exchange', { code: SYNTHETIC_CODE }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN_PROD);

    // Verify request sent to Google
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0]!;
    expect(calledUrl).toBe('https://oauth2.googleapis.com/token');
    expect(calledInit?.method).toBe('POST');
    const sentParams = new URLSearchParams(String(calledInit?.body ?? ''));
    expect(sentParams.get('code')).toBe(SYNTHETIC_CODE);
    expect(sentParams.get('client_id')).toBe(SYNTHETIC_CLIENT_ID);
    expect(sentParams.get('client_secret')).toBe(SYNTHETIC_CLIENT_SECRET);
    expect(sentParams.get('grant_type')).toBe('authorization_code');
    expect(sentParams.get('redirect_uri')).toBe('postmessage');

    // Verify response does not leak refresh_token or id_token
    const rawText = await res.text();
    expect(rawText).not.toContain(SYNTHETIC_REFRESH_TOKEN);
    expect(rawText).not.toContain(SYNTHETIC_ID_TOKEN);

    const json = JSON.parse(rawText) as Record<string, unknown>;
    expect(json.access_token).toBe('synthetic-access-token-1');
    expect(json.expires_in).toBe(3600);
    expect(json.scope).toBe('https://www.googleapis.com/auth/calendar.events');
    expect(json.refresh_token).toBeUndefined();
    expect(json.id_token).toBeUndefined();
    expect(typeof json.refresh_blob).toBe('string');

    const decrypted = await decryptRefreshToken(
      json.refresh_blob as string,
      SYNTHETIC_KEY,
      SYNTHETIC_CLIENT_ID,
    );
    expect(decrypted).toBe(SYNTHETIC_REFRESH_TOKEN);
  });

  it('exchange returns has_refresh:false without refresh_blob when Google omits refresh_token', async () => {
    const fetchMock = vi.fn<FetchLike>(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'synthetic-access-token-2',
          expires_in: 3599,
          scope: 'https://www.googleapis.com/auth/calendar.events',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const handlers = createHandlers(makeEnv(), fetchMock);
    const res = await handlers.exchange(
      makeJsonRequest('/api/exchange', { code: SYNTHETIC_CODE }),
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toEqual({
      access_token: 'synthetic-access-token-2',
      expires_in: 3599,
      scope: 'https://www.googleapis.com/auth/calendar.events',
      has_refresh: false,
    });
    expect('refresh_blob' in json).toBe(false);
  });

  it('exchange maps Google invalid_grant to 400 and network failure to 502 without leaking details', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const invalidGrantFetch = vi.fn<FetchLike>(async () => {
      return new Response(
        JSON.stringify({
          error: 'invalid_grant',
          error_description: 'Sensitive upstream detail that must not leak',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const handlers1 = createHandlers(makeEnv(), invalidGrantFetch);
    const res1 = await handlers1.exchange(
      makeJsonRequest('/api/exchange', { code: SYNTHETIC_CODE }),
    );
    expect(res1.status).toBe(400);
    const text1 = await res1.text();
    expect(JSON.parse(text1)).toEqual({ error: 'invalid_grant' });
    expect(text1).not.toContain('Sensitive upstream detail');

    const networkErrorFetch = vi.fn<FetchLike>(async () => {
      throw new Error('ECONNREFUSED');
    });
    const handlers2 = createHandlers(makeEnv(), networkErrorFetch);
    const res2 = await handlers2.exchange(
      makeJsonRequest('/api/exchange', { code: SYNTHETIC_CODE }),
    );
    expect(res2.status).toBe(502);
    expect(await res2.json()).toEqual({ error: 'upstream_unreachable' });

    // Confirm logs never contain sensitive input
    for (const call of errSpy.mock.calls) {
      const joined = call.join(' ');
      expect(joined).not.toContain(SYNTHETIC_CODE);
      expect(joined).not.toContain(SYNTHETIC_CLIENT_SECRET);
    }
  });

  it('refresh decrypts blob, requests new access_token, handles rotated refresh_token, and rejects invalid blobs', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const blob = await encryptRefreshToken(
      SYNTHETIC_REFRESH_TOKEN,
      SYNTHETIC_KEY,
      SYNTHETIC_CLIENT_ID,
    );

    const fetchMock = vi.fn<FetchLike>(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'synthetic-refreshed-access-token',
          expires_in: 3600,
          scope: 'https://www.googleapis.com/auth/calendar.events',
          refresh_token: 'synthetic-rotated-refresh-token',
          id_token: SYNTHETIC_ID_TOKEN,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const handlers = createHandlers(makeEnv(), fetchMock);
    const res = await handlers.refresh(
      makeJsonRequest('/api/refresh', { refresh_blob: blob }),
    );

    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).not.toContain('synthetic-rotated-refresh-token');
    expect(rawText).not.toContain(SYNTHETIC_REFRESH_TOKEN);
    expect(rawText).not.toContain(SYNTHETIC_ID_TOKEN);

    const json = JSON.parse(rawText) as Record<string, unknown>;
    expect(json.access_token).toBe('synthetic-refreshed-access-token');
    expect(json.expires_in).toBe(3600);
    expect(typeof json.refresh_blob).toBe('string');
    expect(
      await decryptRefreshToken(
        json.refresh_blob as string,
        SYNTHETIC_KEY,
        SYNTHETIC_CLIENT_ID,
      ),
    ).toBe('synthetic-rotated-refresh-token');

    const [, init] = fetchMock.mock.calls[0]!;
    const params = new URLSearchParams(String(init?.body ?? ''));
    expect(params.get('grant_type')).toBe('refresh_token');
    expect(params.get('refresh_token')).toBe(SYNTHETIC_REFRESH_TOKEN);
    expect(params.get('client_secret')).toBe(SYNTHETIC_CLIENT_SECRET);

    // Invalid blob must return 400 invalid_blob and NOT call Google
    fetchMock.mockClear();
    const badRes = await handlers.refresh(
      makeJsonRequest('/api/refresh', { refresh_blob: 'corrupted-blob-value' }),
    );
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ error: 'invalid_blob' });
    expect(fetchMock).not.toHaveBeenCalled();

    for (const call of errSpy.mock.calls) {
      expect(call.join(' ')).not.toContain('corrupted-blob-value');
    }
  });

  it('refresh maps invalid_grant to 400 and upstream outage to 502', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const blob = await encryptRefreshToken(
      SYNTHETIC_REFRESH_TOKEN,
      SYNTHETIC_KEY,
      SYNTHETIC_CLIENT_ID,
    );

    const invalidGrantHandlers = createHandlers(makeEnv(), async () => {
      return new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const res1 = await invalidGrantHandlers.refresh(
      makeJsonRequest('/api/refresh', { refresh_blob: blob }),
    );
    expect(res1.status).toBe(400);
    expect(await res1.json()).toEqual({ error: 'invalid_grant' });

    const outageHandlers = createHandlers(makeEnv(), async () => {
      throw new Error('network down');
    });
    const res2 = await outageHandlers.refresh(
      makeJsonRequest('/api/refresh', { refresh_blob: blob }),
    );
    expect(res2.status).toBe(502);
    expect(await res2.json()).toEqual({ error: 'upstream_unreachable' });
  });

  it('revoke returns 200 ok:true on upstream success and on upstream failure (best effort), and 400 on invalid blob', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const blob = await encryptRefreshToken(
      SYNTHETIC_REFRESH_TOKEN,
      SYNTHETIC_KEY,
      SYNTHETIC_CLIENT_ID,
    );

    // Upstream returns 400
    const failingFetch = vi.fn<FetchLike>(async () => {
      return new Response(JSON.stringify({ error: 'invalid_token' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    const handlersFail = createHandlers(makeEnv(), failingFetch);
    const resFail = await handlersFail.revoke(
      makeJsonRequest('/api/revoke', { refresh_blob: blob }),
    );
    expect(resFail.status).toBe(200);
    expect(await resFail.json()).toEqual({ ok: true });
    expect(failingFetch).toHaveBeenCalledTimes(1);
    const [revokeUrl, revokeInit] = failingFetch.mock.calls[0]!;
    expect(revokeUrl).toBe('https://oauth2.googleapis.com/revoke');
    expect(new URLSearchParams(String(revokeInit?.body ?? '')).get('token')).toBe(
      SYNTHETIC_REFRESH_TOKEN,
    );

    // Upstream throws network error -> still 200 ok:true
    const throwingHandlers = createHandlers(makeEnv(), async () => {
      throw new Error('timeout');
    });
    const resThrow = await throwingHandlers.revoke(
      makeJsonRequest('/api/revoke', { refresh_blob: blob }),
    );
    expect(resThrow.status).toBe(200);
    expect(await resThrow.json()).toEqual({ ok: true });

    // Corrupted blob -> 400 invalid_blob
    failingFetch.mockClear();
    const resInvalid = await handlersFail.revoke(
      makeJsonRequest('/api/revoke', { refresh_blob: 'bad-blob' }),
    );
    expect(resInvalid.status).toBe(400);
    expect(await resInvalid.json()).toEqual({ error: 'invalid_blob' });
    expect(failingFetch).not.toHaveBeenCalled();
  });

  it('thin API endpoint modules export POST and OPTIONS Web-standard handlers', async () => {
    for (const mod of [exchangeApi, refreshApi, revokeApi]) {
      expect(typeof mod.POST).toBe('function');
      expect(typeof mod.OPTIONS).toBe('function');

      const res = await mod.OPTIONS(
        new Request('https://rft-calendar-auth.vercel.app/api/test', {
          method: 'OPTIONS',
          headers: { Origin: ALLOWED_ORIGIN_PROD },
        }),
      );
      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(
        ALLOWED_ORIGIN_PROD,
      );
    }
  });
});
