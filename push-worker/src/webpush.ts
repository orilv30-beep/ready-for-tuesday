import type { PushPayload, PushSubscriptionData } from './types';

const TEXT_ENCODER = new TextEncoder();
const DEFAULT_VAPID_TTL_SECONDS = 12 * 60 * 60;
const MAX_VAPID_TTL_SECONDS = 12 * 60 * 60;
const DEFAULT_RECORD_SIZE = 4096;
const FINAL_RECORD_PADDING_DELIMITER = 0x02;

const WEBPUSH_INFO_PREFIX = TEXT_ENCODER.encode('WebPush: info\0');
const CEK_INFO = TEXT_ENCODER.encode('Content-Encoding: aes128gcm\0');
const NONCE_INFO = TEXT_ENCODER.encode('Content-Encoding: nonce\0');

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function toOwnedBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export function concatBytes(
  ...parts: readonly Uint8Array[]
): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const part of parts) {
    total += part.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const trimmed = input.trim().replace(/=+$/g, '');
  if (trimmed.length === 0 || !BASE64URL_PATTERN.test(trimmed)) {
    throw new Error('Invalid base64url string');
  }
  const padded = trimmed.padEnd(
    trimmed.length + ((4 - (trimmed.length % 4)) % 4),
    '=',
  );
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function encodeJsonBase64Url(value: Record<string, unknown>): string {
  return bytesToBase64Url(TEXT_ENCODER.encode(JSON.stringify(value)));
}

function parseUncompressedP256Point(publicKeyBytes: Uint8Array): {
  x: string;
  y: string;
} {
  if (publicKeyBytes.byteLength !== 65 || publicKeyBytes[0] !== 0x04) {
    throw new Error('Expected 65-byte uncompressed P-256 public key');
  }
  return {
    x: bytesToBase64Url(publicKeyBytes.subarray(1, 33)),
    y: bytesToBase64Url(publicKeyBytes.subarray(33, 65)),
  };
}

async function hmacSha256(
  keyBytes: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    'raw',
    toOwnedBytes(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, toOwnedBytes(data));
  return new Uint8Array(sig);
}

async function hkdfExtract(
  salt: Uint8Array,
  ikm: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(
  prk: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (length <= 0 || length > 32) {
    throw new Error('HKDF expand length must be between 1 and 32 bytes');
  }
  const input = concatBytes(info, new Uint8Array([0x01]));
  const full = await hmacSha256(prk, input);
  return toOwnedBytes(full.subarray(0, length));
}

export interface VapidHeaderParams {
  endpoint: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  nowMs?: number;
  ttlSeconds?: number;
}

export interface VapidHeaderResult {
  jwt: string;
  authorization: string;
}

export async function createVapidAuthorizationHeader(
  params: VapidHeaderParams,
): Promise<VapidHeaderResult> {
  const pubBytes = base64UrlToBytes(params.vapidPublicKey);
  const privBytes = base64UrlToBytes(params.vapidPrivateKey);
  if (privBytes.byteLength !== 32) {
    throw new Error('Expected 32-byte VAPID private key');
  }

  const { x, y } = parseUncompressedP256Point(pubBytes);
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: bytesToBase64Url(privBytes),
      ext: true,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );

  const origin = new URL(params.endpoint).origin;
  const nowSeconds = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const ttl = Math.min(
    MAX_VAPID_TTL_SECONDS,
    Math.max(60, Math.floor(params.ttlSeconds ?? DEFAULT_VAPID_TTL_SECONDS)),
  );

  const headerB64 = encodeJsonBase64Url({ typ: 'JWT', alg: 'ES256' });
  const payloadB64 = encodeJsonBase64Url({
    aud: origin,
    exp: nowSeconds + ttl,
    sub: params.vapidSubject,
  });

  const signingInput = `${headerB64}.${payloadB64}`;
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    TEXT_ENCODER.encode(signingInput),
  );
  const signatureBytes = new Uint8Array(signatureBuffer);
  if (signatureBytes.byteLength !== 64) {
    throw new Error('Unexpected ECDSA signature length');
  }

  const jwt = `${signingInput}.${bytesToBase64Url(signatureBytes)}`;
  return {
    jwt,
    authorization: `vapid t=${jwt}, k=${params.vapidPublicKey}`,
  };
}

export interface EphemeralKeyPairInput {
  privateKeyBytes: Uint8Array;
  publicKeyBytes: Uint8Array;
}

export interface EncryptWebPushParams {
  plaintext: Uint8Array;
  uaPublicKeyBytes: Uint8Array;
  authSecretBytes: Uint8Array;
  salt?: Uint8Array;
  ephemeralKeyPair?: EphemeralKeyPairInput;
  recordSize?: number;
}

export interface EncryptWebPushResult {
  body: Uint8Array<ArrayBuffer>;
  salt: Uint8Array<ArrayBuffer>;
  asPublicKeyBytes: Uint8Array<ArrayBuffer>;
  cek: Uint8Array<ArrayBuffer>;
  nonce: Uint8Array<ArrayBuffer>;
}

export async function encryptWebPushPayload(
  params: EncryptWebPushParams,
): Promise<EncryptWebPushResult> {
  if (
    params.uaPublicKeyBytes.byteLength !== 65 ||
    params.uaPublicKeyBytes[0] !== 0x04
  ) {
    throw new Error('Expected 65-byte uncompressed subscriber p256dh key');
  }
  if (params.authSecretBytes.byteLength !== 16) {
    throw new Error('Expected 16-byte subscriber auth secret');
  }

  const recordSize = params.recordSize ?? DEFAULT_RECORD_SIZE;
  if (
    !Number.isInteger(recordSize) ||
    recordSize < 18 ||
    params.plaintext.byteLength + 1 + 16 > recordSize
  ) {
    throw new Error('Plaintext exceeds single-record size');
  }

  let salt: Uint8Array<ArrayBuffer>;
  if (params.salt) {
    if (params.salt.byteLength !== 16) {
      throw new Error('Expected 16-byte salt');
    }
    salt = toOwnedBytes(params.salt);
  } else {
    salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
  }

  let asPrivateKey: CryptoKey;
  let asPublicKeyBytes: Uint8Array<ArrayBuffer>;

  if (params.ephemeralKeyPair) {
    const { privateKeyBytes, publicKeyBytes } = params.ephemeralKeyPair;
    if (privateKeyBytes.byteLength !== 32) {
      throw new Error('Expected 32-byte ephemeral private key');
    }
    const { x, y } = parseUncompressedP256Point(publicKeyBytes);
    asPrivateKey = await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'EC',
        crv: 'P-256',
        x,
        y,
        d: bytesToBase64Url(privateKeyBytes),
        ext: true,
      },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits'],
    );
    asPublicKeyBytes = toOwnedBytes(publicKeyBytes);
  } else {
    const generated = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    asPrivateKey = generated.privateKey;
    const exportedPublic = await crypto.subtle.exportKey(
      'raw',
      generated.publicKey,
    );
    asPublicKeyBytes = new Uint8Array(exportedPublic);
  }

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    toOwnedBytes(params.uaPublicKeyBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const ecdhSecretBuffer = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asPrivateKey,
    256,
  );
  const ecdhSecret = new Uint8Array(ecdhSecretBuffer);

  // RFC 8291 Section 3.3 & 3.4
  const prkKey = await hkdfExtract(params.authSecretBytes, ecdhSecret);
  const keyInfo = concatBytes(
    WEBPUSH_INFO_PREFIX,
    params.uaPublicKeyBytes,
    asPublicKeyBytes,
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, CEK_INFO, 16);
  const nonce = await hkdfExpand(prk, NONCE_INFO, 12);

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cek,
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );

  const paddedPlaintext = concatBytes(
    params.plaintext,
    new Uint8Array([FINAL_RECORD_PADDING_DELIMITER]),
  );
  const ciphertextBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: 128 },
    aesKey,
    paddedPlaintext,
  );
  const ciphertext = new Uint8Array(ciphertextBuffer);

  // RFC 8188 Section 2.1 header: salt (16) || rs (4 BE) || idlen (1) || keyid (65)
  const header = new Uint8Array(16 + 4 + 1 + asPublicKeyBytes.byteLength);
  header.set(salt, 0);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(16, recordSize, false);
  header[20] = asPublicKeyBytes.byteLength;
  header.set(asPublicKeyBytes, 21);

  return {
    body: concatBytes(header, ciphertext),
    salt,
    asPublicKeyBytes,
    cek,
    nonce,
  };
}

export interface SendWebPushParams {
  subscription: PushSubscriptionData;
  payload: PushPayload;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  fetchFn?: typeof fetch;
  nowMs?: number;
}

export async function sendWebPush(
  params: SendWebPushParams,
): Promise<Response> {
  const plaintext = TEXT_ENCODER.encode(JSON.stringify(params.payload));
  const uaPublicKeyBytes = base64UrlToBytes(params.subscription.keys.p256dh);
  const authSecretBytes = base64UrlToBytes(params.subscription.keys.auth);

  const encrypted = await encryptWebPushPayload({
    plaintext,
    uaPublicKeyBytes,
    authSecretBytes,
  });

  const { authorization } = await createVapidAuthorizationHeader({
    endpoint: params.subscription.endpoint,
    vapidPublicKey: params.vapidPublicKey,
    vapidPrivateKey: params.vapidPrivateKey,
    vapidSubject: params.vapidSubject,
    nowMs: params.nowMs,
  });

  const doFetch = params.fetchFn ?? fetch;
  return doFetch(params.subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '3600',
      Urgency: 'high',
    },
    body: encrypted.body,
  });
}
