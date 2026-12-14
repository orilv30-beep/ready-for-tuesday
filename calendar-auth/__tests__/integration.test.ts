import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHandlers } from '../lib/handlers';

const SYNTHETIC_KEY = Buffer.alloc(32, 0x7b).toString('base64');
const SYNTHETIC_CLIENT_ID = 'synthetic-integration-client-id';
const SYNTHETIC_CLIENT_SECRET = 'synthetic-integration-client-secret';
const SYNTHETIC_CODE = 'synthetic-integration-auth-code';
const SYNTHETIC_REFRESH_TOKEN = 'synthetic-integration-refresh-token';
const ALLOWED_ORIGIN = 'https://orilv30-beep.github.io';

function readNodeRequestBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function nodeToWebRequest(
  req: IncomingMessage,
  baseUrl: string,
): Promise<Request> {
  const url = new URL(req.url ?? '/', baseUrl);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const v of value) {
        headers.append(key, v);
      }
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }

  const method = req.method ?? 'GET';
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return new Request(url, { method, headers });
  }

  const bodyBuf = await readNodeRequestBody(req);
  const bodyBytes = new Uint8Array(new ArrayBuffer(bodyBuf.byteLength));
  bodyBytes.set(bodyBuf);
  return new Request(url, { method, headers, body: bodyBytes });
}

async function writeWebResponseToNode(
  webRes: Response,
  res: ServerResponse,
): Promise<void> {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const bodyBuf = Buffer.from(await webRes.arrayBuffer());
  res.end(bodyBuf);
}

function listenRandomPort(server: http.Server): Promise<string> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

describe('calendar-auth local HTTP integration (exchange -> refresh -> revoke)', () => {
  let googleServer: http.Server;
  let fnServer: http.Server;
  let googleBaseUrl: string;
  let fnBaseUrl: string;

  const revokedTokens = new Set<string>();
  let googleTokenCalls = 0;
  let googleRevokeCalls = 0;

  beforeAll(async () => {
    googleServer = http.createServer(async (req, res) => {
      const raw = (await readNodeRequestBody(req)).toString('utf8');
      const params = new URLSearchParams(raw);

      if (req.url === '/token' && req.method === 'POST') {
        googleTokenCalls++;
        const grantType = params.get('grant_type');
        const clientId = params.get('client_id');
        const clientSecret = params.get('client_secret');

        if (
          clientId !== SYNTHETIC_CLIENT_ID ||
          clientSecret !== SYNTHETIC_CLIENT_SECRET
        ) {
          res.statusCode = 401;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'invalid_client' }));
          return;
        }

        if (grantType === 'authorization_code') {
          if (
            params.get('code') !== SYNTHETIC_CODE ||
            params.get('redirect_uri') !== 'postmessage'
          ) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'invalid_grant' }));
            return;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              access_token: 'synthetic-access-initial',
              expires_in: 3600,
              scope: 'https://www.googleapis.com/auth/calendar.events',
              refresh_token: SYNTHETIC_REFRESH_TOKEN,
              id_token: 'synthetic-id-token-never-forwarded',
            }),
          );
          return;
        }

        if (grantType === 'refresh_token') {
          const token = params.get('refresh_token') ?? '';
          if (token !== SYNTHETIC_REFRESH_TOKEN || revokedTokens.has(token)) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'invalid_grant' }));
            return;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              access_token: 'synthetic-access-refreshed',
              expires_in: 3600,
              scope: 'https://www.googleapis.com/auth/calendar.events',
            }),
          );
          return;
        }
      }

      if (req.url === '/revoke' && req.method === 'POST') {
        googleRevokeCalls++;
        const token = params.get('token') ?? '';
        if (token) {
          revokedTokens.add(token);
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end('{}');
        return;
      }

      res.statusCode = 404;
      res.end('Not found');
    });

    googleBaseUrl = await listenRandomPort(googleServer);

    const handlers = createHandlers({
      GOOGLE_CLIENT_ID: SYNTHETIC_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: SYNTHETIC_CLIENT_SECRET,
      REFRESH_ENC_KEY: SYNTHETIC_KEY,
      GOOGLE_TOKEN_URL: `${googleBaseUrl}/token`,
      GOOGLE_REVOKE_URL: `${googleBaseUrl}/revoke`,
    });

    fnServer = http.createServer(async (req, res) => {
      const webReq = await nodeToWebRequest(req, fnBaseUrl);
      const pathname = new URL(webReq.url).pathname;

      let webRes: Response;
      if (webReq.method === 'OPTIONS') {
        webRes = await handlers.handlePreflight(webReq);
      } else if (pathname === '/api/exchange') {
        webRes = await handlers.exchange(webReq);
      } else if (pathname === '/api/refresh') {
        webRes = await handlers.refresh(webReq);
      } else if (pathname === '/api/revoke') {
        webRes = await handlers.revoke(webReq);
      } else {
        webRes = new Response('Not Found', { status: 404 });
      }

      await writeWebResponseToNode(webRes, res);
    });

    fnBaseUrl = await listenRandomPort(fnServer);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await closeServer(fnServer);
    await closeServer(googleServer);
  });

  it('completes CORS preflight, exchange, refresh, revoke, and rejects revoked refresh over real local HTTP', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // 1. Real CORS preflight: allowed origin
    const preflightOk = await fetch(`${fnBaseUrl}/api/exchange`, {
      method: 'OPTIONS',
      headers: { Origin: ALLOWED_ORIGIN },
    });
    expect(preflightOk.status).toBe(204);
    expect(preflightOk.headers.get('access-control-allow-origin')).toBe(
      ALLOWED_ORIGIN,
    );
    expect(preflightOk.headers.get('access-control-allow-methods')).toBe(
      'POST, OPTIONS',
    );
    expect(preflightOk.headers.get('access-control-allow-headers')).toBe(
      'Content-Type',
    );
    expect(preflightOk.headers.get('vary')).toBe('Origin');

    // 2. Real CORS rejection: disallowed origin must not hit Google
    const callsBeforeBlocked = googleTokenCalls;
    const blockedRes = await fetch(`${fnBaseUrl}/api/exchange`, {
      method: 'POST',
      headers: {
        Origin: 'https://orilv30-beep.github.io.evil.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: SYNTHETIC_CODE }),
    });
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.headers.get('access-control-allow-origin')).toBeNull();
    expect(await blockedRes.json()).toEqual({ error: 'origin_not_allowed' });
    expect(googleTokenCalls).toBe(callsBeforeBlocked);

    // 3. Exchange auth code -> encrypted refresh_blob
    const exchangeRes = await fetch(`${fnBaseUrl}/api/exchange`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: SYNTHETIC_CODE }),
    });
    expect(exchangeRes.status).toBe(200);
    expect(exchangeRes.headers.get('access-control-allow-origin')).toBe(
      ALLOWED_ORIGIN,
    );
    expect(exchangeRes.headers.get('cache-control')).toBe('no-store');

    const exchangeRaw = await exchangeRes.text();
    expect(exchangeRaw).not.toContain(SYNTHETIC_REFRESH_TOKEN);
    expect(exchangeRaw).not.toContain('synthetic-id-token-never-forwarded');

    const exchangeData = JSON.parse(exchangeRaw) as {
      access_token: string;
      expires_in: number;
      scope: string;
      refresh_blob: string;
    };
    expect(exchangeData.access_token).toBe('synthetic-access-initial');
    expect(exchangeData.expires_in).toBe(3600);
    expect(typeof exchangeData.refresh_blob).toBe('string');

    // 4. Refresh using encrypted refresh_blob
    const refreshRes = await fetch(`${fnBaseUrl}/api/refresh`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_blob: exchangeData.refresh_blob }),
    });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.headers.get('access-control-allow-origin')).toBe(
      ALLOWED_ORIGIN,
    );
    expect(refreshRes.headers.get('cache-control')).toBe('no-store');

    const refreshData = (await refreshRes.json()) as {
      access_token: string;
      expires_in: number;
      scope: string;
    };
    expect(refreshData).toEqual({
      access_token: 'synthetic-access-refreshed',
      expires_in: 3600,
      scope: 'https://www.googleapis.com/auth/calendar.events',
    });

    // 5. Revoke using encrypted refresh_blob
    const revokeRes = await fetch(`${fnBaseUrl}/api/revoke`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_blob: exchangeData.refresh_blob }),
    });
    expect(revokeRes.status).toBe(200);
    expect(await revokeRes.json()).toEqual({ ok: true });
    expect(googleRevokeCalls).toBe(1);
    expect(revokedTokens.has(SYNTHETIC_REFRESH_TOKEN)).toBe(true);

    // 6. Refresh after revoke now fails with invalid_grant
    const afterRevokeRes = await fetch(`${fnBaseUrl}/api/refresh`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_blob: exchangeData.refresh_blob }),
    });
    expect(afterRevokeRes.status).toBe(400);
    expect(await afterRevokeRes.json()).toEqual({ error: 'invalid_grant' });
  });
});
