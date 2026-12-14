const BLOB_VERSION = 1;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const GCM_TAG_BYTES = 16;
const MIN_BLOB_BYTES = 1 + IV_BYTES + GCM_TAG_BYTES + 1;
const AAD_PREFIX = 'rft-v1:';

const B64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export type CryptoErrorCode =
  | 'invalid_key'
  | 'invalid_input'
  | 'invalid_blob'
  | 'unsupported_version'
  | 'decrypt_failed';

export class CryptoError extends Error {
  readonly code: CryptoErrorCode;

  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.name = 'CryptoError';
    this.code = code;
  }
}

function buildDecodeTable(alphabet: string): Int16Array {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < alphabet.length; i++) {
    table[alphabet.charCodeAt(i)] = i;
  }
  return table;
}

const B64_DECODE = buildDecodeTable(B64_ALPHABET);
const B64URL_DECODE = buildDecodeTable(B64URL_ALPHABET);

function toArrayBufferBytes(input: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(input.byteLength));
  copy.set(input);
  return copy;
}

function decodeBase64Strict(input: string): Uint8Array<ArrayBuffer> {
  if (typeof input !== 'string' || input.length === 0 || input.length % 4 !== 0) {
    throw new CryptoError('invalid_key', 'Invalid base64 key');
  }

  let padding = 0;
  if (input.endsWith('==')) {
    padding = 2;
  } else if (input.endsWith('=')) {
    padding = 1;
  }

  const dataLen = input.length - padding;
  const outLen = (input.length / 4) * 3 - padding;
  const out = new Uint8Array(new ArrayBuffer(outLen));

  let outIdx = 0;
  for (let i = 0; i < input.length; i += 4) {
    const c0 = i < dataLen ? input.charCodeAt(i) : -1;
    const c1 = i + 1 < dataLen ? input.charCodeAt(i + 1) : -1;
    const c2 = i + 2 < dataLen ? input.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < dataLen ? input.charCodeAt(i + 3) : -1;

    const v0 = c0 >= 0 && c0 < 128 ? (B64_DECODE[c0] ?? -1) : -1;
    const v1 = c1 >= 0 && c1 < 128 ? (B64_DECODE[c1] ?? -1) : -1;
    const v2 = c2 >= 0 && c2 < 128 ? (B64_DECODE[c2] ?? -1) : -1;
    const v3 = c3 >= 0 && c3 < 128 ? (B64_DECODE[c3] ?? -1) : -1;

    if (v0 < 0 || v1 < 0) {
      throw new CryptoError('invalid_key', 'Invalid base64 key');
    }

    const isLastBlock = i + 4 === input.length;
    if (!isLastBlock || padding === 0) {
      if (v2 < 0 || v3 < 0) {
        throw new CryptoError('invalid_key', 'Invalid base64 key');
      }
      const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
      out[outIdx++] = (triple >>> 16) & 0xff;
      out[outIdx++] = (triple >>> 8) & 0xff;
      out[outIdx++] = triple & 0xff;
    } else if (padding === 1) {
      if (v2 < 0 || c3 !== -1 || (v2 & 0x03) !== 0) {
        throw new CryptoError('invalid_key', 'Invalid base64 key');
      }
      const triple = (v0 << 18) | (v1 << 12) | (v2 << 6);
      out[outIdx++] = (triple >>> 16) & 0xff;
      out[outIdx++] = (triple >>> 8) & 0xff;
    } else {
      if (c2 !== -1 || c3 !== -1 || (v1 & 0x0f) !== 0) {
        throw new CryptoError('invalid_key', 'Invalid base64 key');
      }
      const triple = (v0 << 18) | (v1 << 12);
      out[outIdx++] = (triple >>> 16) & 0xff;
    }
  }

  return out;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let result = '';
  const len = bytes.length;
  let i = 0;

  while (i + 2 < len) {
    const b0 = bytes[i++] ?? 0;
    const b1 = bytes[i++] ?? 0;
    const b2 = bytes[i++] ?? 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    result +=
      B64URL_ALPHABET[(triple >>> 18) & 0x3f]! +
      B64URL_ALPHABET[(triple >>> 12) & 0x3f]! +
      B64URL_ALPHABET[(triple >>> 6) & 0x3f]! +
      B64URL_ALPHABET[triple & 0x3f]!;
  }

  const remaining = len - i;
  if (remaining === 1) {
    const b0 = bytes[i] ?? 0;
    result +=
      B64URL_ALPHABET[(b0 >>> 2) & 0x3f]! +
      B64URL_ALPHABET[(b0 << 4) & 0x3f]!;
  } else if (remaining === 2) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const pair = (b0 << 8) | b1;
    result +=
      B64URL_ALPHABET[(pair >>> 10) & 0x3f]! +
      B64URL_ALPHABET[(pair >>> 4) & 0x3f]! +
      B64URL_ALPHABET[(pair << 2) & 0x3f]!;
  }

  return result;
}

function decodeBase64UrlStrict(input: string): Uint8Array<ArrayBuffer> {
  if (typeof input !== 'string' || input.length === 0 || input.length % 4 === 1) {
    throw new CryptoError('invalid_blob', 'Malformed token blob');
  }

  const fullGroups = Math.floor(input.length / 4);
  const remainder = input.length % 4;
  const outLen = fullGroups * 3 + (remainder === 2 ? 1 : remainder === 3 ? 2 : 0);
  const out = new Uint8Array(new ArrayBuffer(outLen));

  let inIdx = 0;
  let outIdx = 0;

  for (let g = 0; g < fullGroups; g++) {
    const c0 = input.charCodeAt(inIdx++);
    const c1 = input.charCodeAt(inIdx++);
    const c2 = input.charCodeAt(inIdx++);
    const c3 = input.charCodeAt(inIdx++);

    const v0 = c0 < 128 ? (B64URL_DECODE[c0] ?? -1) : -1;
    const v1 = c1 < 128 ? (B64URL_DECODE[c1] ?? -1) : -1;
    const v2 = c2 < 128 ? (B64URL_DECODE[c2] ?? -1) : -1;
    const v3 = c3 < 128 ? (B64URL_DECODE[c3] ?? -1) : -1;

    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) {
      throw new CryptoError('invalid_blob', 'Malformed token blob');
    }

    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[outIdx++] = (triple >>> 16) & 0xff;
    out[outIdx++] = (triple >>> 8) & 0xff;
    out[outIdx++] = triple & 0xff;
  }

  if (remainder === 2) {
    const c0 = input.charCodeAt(inIdx++);
    const c1 = input.charCodeAt(inIdx++);
    const v0 = c0 < 128 ? (B64URL_DECODE[c0] ?? -1) : -1;
    const v1 = c1 < 128 ? (B64URL_DECODE[c1] ?? -1) : -1;
    if (v0 < 0 || v1 < 0 || (v1 & 0x0f) !== 0) {
      throw new CryptoError('invalid_blob', 'Malformed token blob');
    }
    out[outIdx++] = ((v0 << 2) | (v1 >>> 4)) & 0xff;
  } else if (remainder === 3) {
    const c0 = input.charCodeAt(inIdx++);
    const c1 = input.charCodeAt(inIdx++);
    const c2 = input.charCodeAt(inIdx++);
    const v0 = c0 < 128 ? (B64URL_DECODE[c0] ?? -1) : -1;
    const v1 = c1 < 128 ? (B64URL_DECODE[c1] ?? -1) : -1;
    const v2 = c2 < 128 ? (B64URL_DECODE[c2] ?? -1) : -1;
    if (v0 < 0 || v1 < 0 || v2 < 0 || (v2 & 0x03) !== 0) {
      throw new CryptoError('invalid_blob', 'Malformed token blob');
    }
    const triple = (v0 << 12) | (v1 << 6) | v2;
    out[outIdx++] = (triple >>> 10) & 0xff;
    out[outIdx++] = (triple >>> 2) & 0xff;
  }

  return out;
}

function decodeKeyBytes(keyB64: string): Uint8Array<ArrayBuffer> {
  const bytes = decodeBase64Strict(keyB64);
  if (bytes.byteLength !== KEY_BYTES) {
    throw new CryptoError('invalid_key', 'Encryption key must be 32 bytes');
  }
  return bytes;
}

export function isValidEncKey(keyB64: string | undefined): boolean {
  if (typeof keyB64 !== 'string' || keyB64.length === 0) {
    return false;
  }
  try {
    decodeKeyBytes(keyB64);
    return true;
  } catch {
    return false;
  }
}

function buildAad(clientId: string): Uint8Array<ArrayBuffer> {
  return toArrayBufferBytes(new TextEncoder().encode(`${AAD_PREFIX}${clientId}`));
}

async function importAesKey(
  keyBytes: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[],
): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM', length: 256 },
    false,
    usages,
  );
}

export async function encryptRefreshToken(
  plain: string,
  keyB64: string,
  clientId: string,
): Promise<string> {
  if (typeof plain !== 'string' || plain.length === 0) {
    throw new CryptoError('invalid_input', 'Refresh token must be a non-empty string');
  }
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw new CryptoError('invalid_input', 'Client ID must be a non-empty string');
  }

  const keyBytes = decodeKeyBytes(keyB64);
  const key = await importAesKey(keyBytes, ['encrypt']);
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  globalThis.crypto.getRandomValues(iv);

  const aad = buildAad(clientId);
  const plainBytes = toArrayBufferBytes(new TextEncoder().encode(plain));

  const cipherBuffer = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
    key,
    plainBytes,
  );
  const cipherBytes = new Uint8Array(cipherBuffer);

  const packed = new Uint8Array(1 + IV_BYTES + cipherBytes.byteLength);
  packed[0] = BLOB_VERSION;
  packed.set(iv, 1);
  packed.set(cipherBytes, 1 + IV_BYTES);

  return encodeBase64Url(packed);
}

export async function decryptRefreshToken(
  blob: string,
  keyB64: string,
  clientId: string,
): Promise<string> {
  if (typeof blob !== 'string' || blob.length === 0) {
    throw new CryptoError('invalid_blob', 'Malformed token blob');
  }
  if (typeof clientId !== 'string' || clientId.length === 0) {
    throw new CryptoError('invalid_input', 'Client ID must be a non-empty string');
  }

  const keyBytes = decodeKeyBytes(keyB64);
  const raw = decodeBase64UrlStrict(blob);

  if (raw.byteLength < MIN_BLOB_BYTES) {
    throw new CryptoError('invalid_blob', 'Truncated token blob');
  }

  if (raw[0] !== BLOB_VERSION) {
    throw new CryptoError('unsupported_version', 'Unsupported token blob version');
  }

  const iv = toArrayBufferBytes(raw.subarray(1, 1 + IV_BYTES));
  const ciphertext = toArrayBufferBytes(raw.subarray(1 + IV_BYTES));
  const key = await importAesKey(keyBytes, ['decrypt']);
  const aad = buildAad(clientId);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key,
      ciphertext,
    );
  } catch {
    throw new CryptoError('decrypt_failed', 'Unable to decrypt token blob');
  }

  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(plainBuffer);
  } catch {
    throw new CryptoError('decrypt_failed', 'Unable to decode token');
  }

  if (decoded.length === 0) {
    throw new CryptoError('decrypt_failed', 'Empty decrypted token');
  }

  return decoded;
}
