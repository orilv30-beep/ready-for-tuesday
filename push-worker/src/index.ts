import type {
  ExecutionContext,
  PushSubscriptionData,
  PushWorkerEnv,
  ScheduledEvent,
  StoredPushJob,
} from './types';
import { base64UrlToBytes, sendWebPush } from './webpush';

const TEXT_ENCODER = new TextEncoder();

export const DEFAULT_ALLOWED_ORIGINS =
  'https://orilv30-beep.github.io,http://localhost:5173,http://localhost:4173';

const MAX_BODY_BYTES = 4 * 1024;
const MAX_PENDING_JOBS_PER_ENDPOINT = 10;
const MAX_JOBS_PER_CRON_RUN = 40;
const MAX_ATTEMPTS = 3;

const FIRE_AT_PAST_TOLERANCE_MS = 60_000;
const FIRE_AT_MAX_FUTURE_MS = 36 * 60 * 60_000;
const DUE_WINDOW_AHEAD_MS = 30_000;
const STALE_JOB_CUTOFF_MS = 10 * 60_000;
const MIN_KV_TTL_SECONDS = 600;
const KV_TTL_BUFFER_SECONDS = 1800;

const JOB_KEY_REGEX = /^[A-Za-z0-9:._-]{1,80}$/;
const MAX_ENDPOINT_LENGTH = 2048;
const MAX_TITLE_LENGTH = 80;
const MAX_BODY_LENGTH = 200;
const MAX_TAG_LENGTH = 80;
const MAX_URL_LENGTH = 200;

function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const source =
    raw && raw.trim().length > 0 ? raw : DEFAULT_ALLOWED_ORIGINS;
  const origins = new Set<string>();
  for (const part of source.split(',')) {
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      origins.add(trimmed);
    }
  }
  return origins;
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  allowedOrigin?: string | null,
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Vary', 'Origin');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (
    typeof endpoint !== 'string' ||
    endpoint.length === 0 ||
    endpoint.length > MAX_ENDPOINT_LENGTH
  ) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') {
    return false;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return false;
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'web.push.apple.com') {
    return true;
  }
  if (host.endsWith('.push.apple.com') && host.length > '.push.apple.com'.length) {
    return true;
  }
  if (host === 'fcm.googleapis.com') {
    return true;
  }
  if (host === 'updates.push.services.mozilla.com') {
    return true;
  }
  if (
    host.endsWith('.notify.windows.com') &&
    host.length > '.notify.windows.com'.length
  ) {
    return true;
  }
  return false;
}

function isValidRelativeUrl(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > MAX_URL_LENGTH) {
    return false;
  }
  if (/[\r\n\0]/.test(url)) {
    return false;
  }
  if (url === '') {
    return true;
  }
  if (url.startsWith('//')) {
    return false;
  }
  return url.startsWith('/') || url.startsWith('./');
}

function validateSubscription(value: unknown): PushSubscriptionData | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.endpoint !== 'string' || !isAllowedPushEndpoint(obj.endpoint)) {
    return null;
  }
  const keys = obj.keys;
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) {
    return null;
  }
  const keysObj = keys as Record<string, unknown>;
  if (typeof keysObj.p256dh !== 'string' || typeof keysObj.auth !== 'string') {
    return null;
  }
  try {
    const p256dhBytes = base64UrlToBytes(keysObj.p256dh);
    const authBytes = base64UrlToBytes(keysObj.auth);
    if (p256dhBytes.byteLength !== 65 || p256dhBytes[0] !== 0x04) {
      return null;
    }
    if (authBytes.byteLength !== 16) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    endpoint: obj.endpoint,
    keys: {
      p256dh: keysObj.p256dh.trim(),
      auth: keysObj.auth.trim(),
    },
  };
}

export async function hashEndpoint16Hex(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    TEXT_ENCODER.encode(endpoint),
  );
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 8; i += 1) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

export function formatDueKey(
  fireAtMs: number,
  endpointHash: string,
  jobKey: string,
): string {
  const paddedTime = String(Math.max(0, Math.floor(fireAtMs))).padStart(
    13,
    '0',
  );
  return `due:${paddedTime}:${endpointHash}:${jobKey}`;
}

export function formatJobKey(endpointHash: string, jobKey: string): string {
  return `job:${endpointHash}:${jobKey}`;
}

function parseDueKey(
  key: string,
): { fireAtMs: number; endpointHash: string; jobKey: string } | null {
  if (!key.startsWith('due:')) {
    return null;
  }
  const rest = key.slice(4);
  const firstColon = rest.indexOf(':');
  if (firstColon !== 13) {
    return null;
  }
  const timeStr = rest.slice(0, 13);
  if (!/^\d{13}$/.test(timeStr)) {
    return null;
  }
  const afterTime = rest.slice(14);
  const secondColon = afterTime.indexOf(':');
  if (secondColon !== 16) {
    return null;
  }
  const endpointHash = afterTime.slice(0, 16);
  const jobKey = afterTime.slice(17);
  if (!/^[0-9a-f]{16}$/.test(endpointHash) || !JOB_KEY_REGEX.test(jobKey)) {
    return null;
  }
  return {
    fireAtMs: Number(timeStr),
    endpointHash,
    jobKey,
  };
}

type BodyParseResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: 400 | 413; error: string };

async function readJsonBodyLimited(request: Request): Promise<BodyParseResult> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader !== null) {
    const declared = Number(contentLengthHeader.trim());
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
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
      const text = await request.text();
      rawBytes = TEXT_ENCODER.encode(text);
      if (rawBytes.byteLength > MAX_BODY_BYTES) {
        return { ok: false, status: 413, error: 'payload_too_large' };
      }
    }
  } catch {
    return { ok: false, status: 400, error: 'invalid_body' };
  }

  try {
    const parsed = JSON.parse(new TextDecoder().decode(rawBytes)) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'invalid_json_object' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'invalid_json' };
  }
}

async function countPendingJobsForEndpoint(
  kv: PushWorkerEnv['PUSH_JOBS'],
  endpointHash: string,
): Promise<number> {
  const prefix = `job:${endpointHash}:`;
  let count = 0;
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix, cursor, limit: 100 });
    count += page.keys.length;
    if (count >= MAX_PENDING_JOBS_PER_ENDPOINT) {
      return count;
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return count;
}

function computeKvTtlSeconds(fireAtMs: number, nowMs: number): number {
  const deltaSeconds = Math.ceil((fireAtMs - nowMs) / 1000);
  return Math.max(MIN_KV_TTL_SECONDS, deltaSeconds + KV_TTL_BUFFER_SECONDS);
}

export interface HandleFetchOptions {
  nowMs?: number;
}

export async function handleFetch(
  request: Request,
  env: PushWorkerEnv,
  options?: HandleFetchOptions,
): Promise<Response> {
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const originHeader = request.headers.get('origin');
  const originAllowed =
    originHeader !== null && allowedOrigins.has(originHeader);

  if (request.method === 'OPTIONS') {
    if (!originAllowed) {
      return jsonResponse(403, { error: 'origin_not_allowed' }, null);
    }
    const headers = new Headers({
      'Access-Control-Allow-Origin': originHeader,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
      'Cache-Control': 'no-store',
    });
    return new Response(null, { status: 204, headers });
  }

  if (originHeader !== null && !originAllowed) {
    return jsonResponse(403, { error: 'origin_not_allowed' }, null);
  }
  const corsOrigin = originAllowed ? originHeader : null;

  const pathname = new URL(request.url).pathname;

  if (pathname === '/config') {
    if (request.method !== 'GET') {
      return jsonResponse(405, { error: 'method_not_allowed' }, corsOrigin);
    }
    const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? '';
    if (!publicKey) {
      return jsonResponse(500, { error: 'vapid_not_configured' }, corsOrigin);
    }
    return jsonResponse(200, { publicKey }, corsOrigin);
  }

  if (pathname === '/schedule') {
    if (request.method !== 'POST') {
      return jsonResponse(405, { error: 'method_not_allowed' }, corsOrigin);
    }
    const parsedBody = await readJsonBodyLimited(request);
    if (!parsedBody.ok) {
      return jsonResponse(
        parsedBody.status,
        { error: parsedBody.error },
        corsOrigin,
      );
    }
    const data = parsedBody.data;
    const subscription = validateSubscription(data.subscription);
    if (!subscription) {
      return jsonResponse(400, { error: 'invalid_subscription' }, corsOrigin);
    }
    if (typeof data.jobKey !== 'string' || !JOB_KEY_REGEX.test(data.jobKey)) {
      return jsonResponse(400, { error: 'invalid_job_key' }, corsOrigin);
    }
    const nowMs = options?.nowMs ?? Date.now();
    if (typeof data.fireAtMs !== 'number' || !Number.isFinite(data.fireAtMs)) {
      return jsonResponse(400, { error: 'invalid_fire_at' }, corsOrigin);
    }
    const fireAtMs = Math.floor(data.fireAtMs);
    if (
      fireAtMs < nowMs - FIRE_AT_PAST_TOLERANCE_MS ||
      fireAtMs > nowMs + FIRE_AT_MAX_FUTURE_MS
    ) {
      return jsonResponse(400, { error: 'fire_at_out_of_range' }, corsOrigin);
    }
    if (
      typeof data.title !== 'string' ||
      data.title.trim().length === 0 ||
      data.title.length > MAX_TITLE_LENGTH
    ) {
      return jsonResponse(400, { error: 'invalid_title' }, corsOrigin);
    }
    if (typeof data.body !== 'string' || data.body.length > MAX_BODY_LENGTH) {
      return jsonResponse(400, { error: 'invalid_body_text' }, corsOrigin);
    }
    if (
      typeof data.tag !== 'string' ||
      data.tag.trim().length === 0 ||
      data.tag.length > MAX_TAG_LENGTH ||
      /[\r\n\0]/.test(data.tag)
    ) {
      return jsonResponse(400, { error: 'invalid_tag' }, corsOrigin);
    }
    if (!isValidRelativeUrl(data.url)) {
      return jsonResponse(400, { error: 'invalid_url' }, corsOrigin);
    }

    const endpointHash = await hashEndpoint16Hex(subscription.endpoint);
    const jobStorageKey = formatJobKey(endpointHash, data.jobKey);
    const dueStorageKey = formatDueKey(fireAtMs, endpointHash, data.jobKey);

    const existingRaw = await env.PUSH_JOBS.get(jobStorageKey);
    let previousDueKey: string | null = null;
    if (existingRaw) {
      try {
        const parsedExisting = JSON.parse(existingRaw) as Partial<StoredPushJob>;
        if (typeof parsedExisting.dueKey === 'string') {
          previousDueKey = parsedExisting.dueKey;
        }
      } catch {
        // Overwrite malformed record
      }
    } else {
      const pendingCount = await countPendingJobsForEndpoint(
        env.PUSH_JOBS,
        endpointHash,
      );
      if (pendingCount >= MAX_PENDING_JOBS_PER_ENDPOINT) {
        return jsonResponse(
          429,
          { error: 'too_many_pending_jobs' },
          corsOrigin,
        );
      }
    }

    const ttlSeconds = computeKvTtlSeconds(fireAtMs, nowMs);
    const storedJob: StoredPushJob = {
      subscription,
      jobKey: data.jobKey,
      fireAtMs,
      title: data.title,
      body: data.body,
      tag: data.tag,
      url: data.url,
      attempts: 0,
      dueKey: dueStorageKey,
    };

    if (previousDueKey && previousDueKey !== dueStorageKey) {
      await env.PUSH_JOBS.delete(previousDueKey);
    }

    await env.PUSH_JOBS.put(jobStorageKey, JSON.stringify(storedJob), {
      expirationTtl: ttlSeconds,
    });
    await env.PUSH_JOBS.put(dueStorageKey, '', {
      expirationTtl: ttlSeconds,
    });

    return jsonResponse(200, { ok: true }, corsOrigin);
  }

  if (pathname === '/cancel') {
    if (request.method !== 'POST') {
      return jsonResponse(405, { error: 'method_not_allowed' }, corsOrigin);
    }
    const parsedBody = await readJsonBodyLimited(request);
    if (!parsedBody.ok) {
      return jsonResponse(
        parsedBody.status,
        { error: parsedBody.error },
        corsOrigin,
      );
    }
    const data = parsedBody.data;
    if (
      typeof data.endpoint !== 'string' ||
      !isAllowedPushEndpoint(data.endpoint)
    ) {
      return jsonResponse(400, { error: 'invalid_endpoint' }, corsOrigin);
    }
    if (typeof data.jobKey !== 'string' || !JOB_KEY_REGEX.test(data.jobKey)) {
      return jsonResponse(400, { error: 'invalid_job_key' }, corsOrigin);
    }

    const endpointHash = await hashEndpoint16Hex(data.endpoint);
    const jobStorageKey = formatJobKey(endpointHash, data.jobKey);
    const existingRaw = await env.PUSH_JOBS.get(jobStorageKey);
    if (existingRaw) {
      try {
        const parsedExisting = JSON.parse(existingRaw) as Partial<StoredPushJob>;
        if (typeof parsedExisting.dueKey === 'string') {
          await env.PUSH_JOBS.delete(parsedExisting.dueKey);
        }
      } catch {
        // Ignore malformed record
      }
      await env.PUSH_JOBS.delete(jobStorageKey);
    }

    return jsonResponse(200, { ok: true }, corsOrigin);
  }

  return jsonResponse(404, { error: 'not_found' }, corsOrigin);
}

export interface ProcessDueJobsOptions {
  nowMs?: number;
  fetchFn?: typeof fetch;
  maxJobs?: number;
}

export interface ProcessDueJobsResult {
  processed: number;
  sent: number;
  retried: number;
  dropped: number;
}

export async function processDueJobs(
  env: PushWorkerEnv,
  options?: ProcessDueJobsOptions,
): Promise<ProcessDueJobsResult> {
  const nowMs = options?.nowMs ?? Date.now();
  const maxJobs = options?.maxJobs ?? MAX_JOBS_PER_CRON_RUN;
  const dueCutoffMs = nowMs + DUE_WINDOW_AHEAD_MS;

  let processed = 0;
  let sent = 0;
  let retried = 0;
  let dropped = 0;

  let cursor: string | undefined;
  let reachedFuture = false;

  while (!reachedFuture && processed < maxJobs) {
    const page = await env.PUSH_JOBS.list({ prefix: 'due:', cursor });

    for (const entry of page.keys) {
      if (processed >= maxJobs) {
        break;
      }

      const parsedDue = parseDueKey(entry.name);
      if (!parsedDue) {
        await env.PUSH_JOBS.delete(entry.name);
        dropped += 1;
        continue;
      }

      if (parsedDue.fireAtMs > dueCutoffMs) {
        reachedFuture = true;
        break;
      }

      const jobStorageKey = formatJobKey(
        parsedDue.endpointHash,
        parsedDue.jobKey,
      );
      const rawJob = await env.PUSH_JOBS.get(jobStorageKey);
      if (!rawJob) {
        await env.PUSH_JOBS.delete(entry.name);
        dropped += 1;
        continue;
      }

      let job: StoredPushJob;
      try {
        job = JSON.parse(rawJob) as StoredPushJob;
      } catch {
        await env.PUSH_JOBS.delete(entry.name);
        await env.PUSH_JOBS.delete(jobStorageKey);
        dropped += 1;
        continue;
      }

      // Stale due key from an older schedule of the same jobKey
      if (job.dueKey && job.dueKey !== entry.name) {
        await env.PUSH_JOBS.delete(entry.name);
        dropped += 1;
        continue;
      }

      // Discard jobs whose scheduled time passed more than 10 minutes ago
      if (nowMs - job.fireAtMs > STALE_JOB_CUTOFF_MS) {
        await env.PUSH_JOBS.delete(entry.name);
        await env.PUSH_JOBS.delete(jobStorageKey);
        dropped += 1;
        continue;
      }

      processed += 1;

      let shouldRetry = false;
      try {
        const res = await sendWebPush({
          subscription: job.subscription,
          payload: {
            title: job.title,
            body: job.body,
            tag: job.tag,
            url: job.url,
          },
          vapidPublicKey: env.VAPID_PUBLIC_KEY,
          vapidPrivateKey: env.VAPID_PRIVATE_KEY,
          vapidSubject: env.VAPID_SUBJECT,
          fetchFn: options?.fetchFn,
          nowMs,
        });

        if (res.status >= 200 && res.status < 300) {
          await env.PUSH_JOBS.delete(entry.name);
          await env.PUSH_JOBS.delete(jobStorageKey);
          sent += 1;
        } else if (res.status === 404 || res.status === 410) {
          await env.PUSH_JOBS.delete(entry.name);
          await env.PUSH_JOBS.delete(jobStorageKey);
          dropped += 1;
        } else if (res.status === 429 || res.status >= 500) {
          shouldRetry = true;
        } else {
          // Other 4xx permanent error
          await env.PUSH_JOBS.delete(entry.name);
          await env.PUSH_JOBS.delete(jobStorageKey);
          dropped += 1;
        }
      } catch {
        shouldRetry = true;
      }

      if (shouldRetry) {
        const nextAttempts = (job.attempts ?? 0) + 1;
        if (nextAttempts >= MAX_ATTEMPTS) {
          await env.PUSH_JOBS.delete(entry.name);
          await env.PUSH_JOBS.delete(jobStorageKey);
          dropped += 1;
        } else {
          const updatedJob: StoredPushJob = {
            ...job,
            attempts: nextAttempts,
          };
          await env.PUSH_JOBS.put(jobStorageKey, JSON.stringify(updatedJob), {
            expirationTtl: MIN_KV_TTL_SECONDS,
          });
          retried += 1;
        }
      }
    }

    if (page.list_complete || !page.cursor) {
      break;
    }
    cursor = page.cursor;
  }

  return { processed, sent, retried, dropped };
}

export default {
  async fetch(
    request: Request,
    env: PushWorkerEnv,
    _ctx: ExecutionContext,
  ): Promise<Response> {
    return handleFetch(request, env);
  },

  async scheduled(
    _event: ScheduledEvent,
    env: PushWorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(processDueJobs(env));
  },
};
