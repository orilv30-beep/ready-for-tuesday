import {
  decryptRefreshToken,
  encryptRefreshToken,
  isValidEncKey,
} from './crypto';

export type EnvMap = Record<string, string | undefined>;
export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface CalendarAuthHandlers {
  exchange: (request: Request) => Promise<Response>;
  refresh: (request: Request) => Promise<Response>;
  revoke: (request: Request) => Promise<Response>;
  handlePreflight: (request: Request) => Promise<Response>;
}

const DEFAULT_ALLOWED_ORIGINS =
  'https://orilv30-beep.github.io,http://localhost:5173';
const DEFAULT_GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DEFAULT_GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

const MAX_BODY_BYTES = 8 * 1024;
const MAX_CODE_LENGTH = 2048;
const MAX_BLOB_LENGTH = 4096;
const CORS_MAX_AGE_SECONDS = '600';

interface ResolvedConfig {
  clientId: string;
  clientSecret: string;
  refreshEncKey: string;
  tokenUrl: string;
  revokeUrl: string;
}

type BodyParseResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: 400 | 413; error: 'bad_request' | 'payload_too_large' };

function parseAllowedOrigins(env: EnvMap): Set<string> {
  const raw = env.ALLOWED_ORIGINS?.trim();
  const source = raw && raw.length > 0 ? raw : DEFAULT_ALLOWED_ORIGINS;
  const origins = new Set<string>();
  for (const part of source.split(',')) {
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      origins.add(trimmed);
    }
  }
  return origins;
}

function resolveConfig(env: EnvMap): ResolvedConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const refreshEncKey = env.REFRESH_ENC_KEY?.trim() ?? '';

  if (
    clientId.length === 0 ||
    clientSecret.length === 0 ||
    !isValidEncKey(refreshEncKey)
  ) {
    return null;
  }

  const tokenUrlRaw = env.GOOGLE_TOKEN_URL?.trim();
  const revokeUrlRaw = env.GOOGLE_REVOKE_URL?.trim();

  return {
    clientId,
    clientSecret,
    refreshEncKey,
    tokenUrl:
      tokenUrlRaw && tokenUrlRaw.length > 0
        ? tokenUrlRaw
        : DEFAULT_GOOGLE_TOKEN_URL,
    revokeUrl:
      revokeUrlRaw && revokeUrlRaw.length > 0
        ? revokeUrlRaw
        : DEFAULT_GOOGLE_REVOKE_URL,
  };
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  allowedOrigin?: string,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  if (allowedOrigin !== undefined) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Vary', 'Origin');
  }

  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }

  return new Response(JSON.stringify(body), { status, headers });
}

function getAllowedOrigin(
  request: Request,
  allowedOrigins: Set<string>,
): string | null {
  const origin = request.headers.get('origin');
  if (!origin || !allowedOrigins.has(origin)) {
    return null;
  }
  return origin;
}

function isJsonContentType(request: Request): boolean {
  const contentType = request.headers.get('content-type');
  if (!contentType) {
    return false;
  }
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json';
}

async function readJsonBodyLimited(request: Request): Promise<BodyParseResult> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader.trim());
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
      return { ok: false, status: 413, error: 'payload_too_large' };
    }
  }

  let rawBytes: Uint8Array;
  try {
    if (request.body) {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          total += value.byteLength;
          if (total > MAX_BODY_BYTES) {
            await reader.cancel().catch(() => {});
            return { ok: false, status: 413, error: 'payload_too_large' };
          }
          chunks.push(value);
        }
      }

      rawBytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        rawBytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    } else {
      const buf = await request.arrayBuffer();
      if (buf.byteLength > MAX_BODY_BYTES) {
        return { ok: false, status: 413, error: 'payload_too_large' };
      }
      rawBytes = new Uint8Array(buf);
    }
  } catch {
    return { ok: false, status: 400, error: 'bad_request' };
  }

  if (rawBytes.byteLength === 0) {
    return { ok: false, status: 400, error: 'bad_request' };
  }

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
  } catch {
    return { ok: false, status: 400, error: 'bad_request' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, error: 'bad_request' };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: 'bad_request' };
  }

  return { ok: true, data: parsed as Record<string, unknown> };
}

function readStringField(
  data: Record<string, unknown>,
  field: string,
  maxLength: number,
): string | null {
  const value = data[field];
  if (typeof value !== 'string') {
    return null;
  }
  if (value.trim().length === 0 || value.length > maxLength) {
    return null;
  }
  return value;
}

interface GoogleTokenSuccess {
  access_token: string;
  expires_in: number;
  scope: string;
  refresh_token?: string;
}

async function parseGoogleJson(
  response: Response,
): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await response.json();
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function extractTokenFields(
  data: Record<string, unknown>,
): GoogleTokenSuccess | null {
  const accessToken = data.access_token;
  const expiresIn = data.expires_in;

  if (typeof accessToken !== 'string' || accessToken.length === 0) {
    return null;
  }
  if (typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    return null;
  }

  const scope = typeof data.scope === 'string' ? data.scope : '';
  const refreshToken =
    typeof data.refresh_token === 'string' && data.refresh_token.length > 0
      ? data.refresh_token
      : undefined;

  return {
    access_token: accessToken,
    expires_in: expiresIn,
    scope,
    ...(refreshToken !== undefined ? { refresh_token: refreshToken } : {}),
  };
}

export function createHandlers(
  env: EnvMap,
  fetchImpl: FetchLike = fetch,
): CalendarAuthHandlers {
  const allowedOrigins = parseAllowedOrigins(env);

  async function handlePreflight(request: Request): Promise<Response> {
    const origin = getAllowedOrigin(request, allowedOrigins);
    if (!origin) {
      return jsonResponse(403, { error: 'origin_not_allowed' });
    }

    const headers = new Headers({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': CORS_MAX_AGE_SECONDS,
      Vary: 'Origin',
      'Cache-Control': 'no-store',
    });

    return new Response(null, { status: 204, headers });
  }

  async function validatePostRequest(request: Request): Promise<
    | {
        ok: true;
        origin: string;
        config: ResolvedConfig;
        body: Record<string, unknown>;
      }
    | { ok: false; response: Response }
  > {
    const origin = getAllowedOrigin(request, allowedOrigins);
    if (!origin) {
      return {
        ok: false,
        response: jsonResponse(403, { error: 'origin_not_allowed' }),
      };
    }

    if (request.method !== 'POST') {
      return {
        ok: false,
        response: jsonResponse(
          405,
          { error: 'method_not_allowed' },
          origin,
          { Allow: 'POST, OPTIONS' },
        ),
      };
    }

    const config = resolveConfig(env);
    if (!config) {
      console.error('server_not_configured');
      return {
        ok: false,
        response: jsonResponse(
          500,
          { error: 'server_not_configured' },
          origin,
        ),
      };
    }

    if (!isJsonContentType(request)) {
      return {
        ok: false,
        response: jsonResponse(400, { error: 'bad_request' }, origin),
      };
    }

    const parsedBody = await readJsonBodyLimited(request);
    if (!parsedBody.ok) {
      return {
        ok: false,
        response: jsonResponse(
          parsedBody.status,
          { error: parsedBody.error },
          origin,
        ),
      };
    }

    return { ok: true, origin, config, body: parsedBody.data };
  }

  async function exchange(request: Request): Promise<Response> {
    const checked = await validatePostRequest(request);
    if (!checked.ok) {
      return checked.response;
    }

    const { origin, config, body } = checked;
    const code = readStringField(body, 'code', MAX_CODE_LENGTH);
    if (!code) {
      return jsonResponse(400, { error: 'bad_request' }, origin);
    }

    const form = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      redirect_uri: 'postmessage',
    });

    let upstreamRes: Response;
    try {
      upstreamRes = await fetchImpl(config.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
      });
    } catch {
      console.error('exchange_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    if (upstreamRes.status >= 500) {
      console.error('exchange_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    const upstreamData = await parseGoogleJson(upstreamRes);
    if (!upstreamData) {
      console.error('exchange_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    if (!upstreamRes.ok) {
      if (upstreamData.error === 'invalid_grant') {
        console.error('exchange_invalid_grant');
        return jsonResponse(400, { error: 'invalid_grant' }, origin);
      }
      console.error('exchange_failed');
      return jsonResponse(400, { error: 'exchange_failed' }, origin);
    }

    const tokenFields = extractTokenFields(upstreamData);
    if (!tokenFields) {
      console.error('exchange_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    if (tokenFields.refresh_token) {
      try {
        const refreshBlob = await encryptRefreshToken(
          tokenFields.refresh_token,
          config.refreshEncKey,
          config.clientId,
        );
        return jsonResponse(
          200,
          {
            access_token: tokenFields.access_token,
            expires_in: tokenFields.expires_in,
            scope: tokenFields.scope,
            refresh_blob: refreshBlob,
          },
          origin,
        );
      } catch {
        console.error('server_not_configured');
        return jsonResponse(500, { error: 'server_not_configured' }, origin);
      }
    }

    return jsonResponse(
      200,
      {
        access_token: tokenFields.access_token,
        expires_in: tokenFields.expires_in,
        scope: tokenFields.scope,
        has_refresh: false,
      },
      origin,
    );
  }

  async function refresh(request: Request): Promise<Response> {
    const checked = await validatePostRequest(request);
    if (!checked.ok) {
      return checked.response;
    }

    const { origin, config, body } = checked;
    const refreshBlob = readStringField(body, 'refresh_blob', MAX_BLOB_LENGTH);
    if (!refreshBlob) {
      return jsonResponse(400, { error: 'bad_request' }, origin);
    }

    let refreshToken: string;
    try {
      refreshToken = await decryptRefreshToken(
        refreshBlob,
        config.refreshEncKey,
        config.clientId,
      );
    } catch {
      console.error('refresh_invalid_blob');
      return jsonResponse(400, { error: 'invalid_blob' }, origin);
    }

    const form = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'refresh_token',
    });

    let upstreamRes: Response;
    try {
      upstreamRes = await fetchImpl(config.tokenUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
      });
    } catch {
      console.error('refresh_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    if (upstreamRes.status >= 500) {
      console.error('refresh_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    const upstreamData = await parseGoogleJson(upstreamRes);
    if (!upstreamData) {
      console.error('refresh_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    if (!upstreamRes.ok) {
      if (upstreamData.error === 'invalid_grant') {
        console.error('refresh_invalid_grant');
        return jsonResponse(400, { error: 'invalid_grant' }, origin);
      }
      console.error('refresh_failed');
      return jsonResponse(400, { error: 'refresh_failed' }, origin);
    }

    const tokenFields = extractTokenFields(upstreamData);
    if (!tokenFields) {
      console.error('refresh_upstream_unreachable');
      return jsonResponse(502, { error: 'upstream_unreachable' }, origin);
    }

    const responsePayload: Record<string, unknown> = {
      access_token: tokenFields.access_token,
      expires_in: tokenFields.expires_in,
      scope: tokenFields.scope,
    };

    if (tokenFields.refresh_token) {
      try {
        responsePayload.refresh_blob = await encryptRefreshToken(
          tokenFields.refresh_token,
          config.refreshEncKey,
          config.clientId,
        );
      } catch {
        console.error('server_not_configured');
        return jsonResponse(500, { error: 'server_not_configured' }, origin);
      }
    }

    return jsonResponse(200, responsePayload, origin);
  }

  async function revoke(request: Request): Promise<Response> {
    const checked = await validatePostRequest(request);
    if (!checked.ok) {
      return checked.response;
    }

    const { origin, config, body } = checked;
    const refreshBlob = readStringField(body, 'refresh_blob', MAX_BLOB_LENGTH);
    if (!refreshBlob) {
      return jsonResponse(400, { error: 'bad_request' }, origin);
    }

    let refreshToken: string;
    try {
      refreshToken = await decryptRefreshToken(
        refreshBlob,
        config.refreshEncKey,
        config.clientId,
      );
    } catch {
      console.error('revoke_invalid_blob');
      return jsonResponse(400, { error: 'invalid_blob' }, origin);
    }

    const form = new URLSearchParams({
      token: refreshToken,
    });

    try {
      const upstreamRes = await fetchImpl(config.revokeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      if (!upstreamRes.ok) {
        console.error('revoke_upstream_failed');
      }
    } catch {
      console.error('revoke_upstream_failed');
    }

    return jsonResponse(200, { ok: true }, origin);
  }

  return {
    exchange,
    refresh,
    revoke,
    handlePreflight,
  };
}
