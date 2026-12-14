import { describe, expect, it } from 'vitest';
import {
  CryptoError,
  decryptRefreshToken,
  encryptRefreshToken,
  isValidEncKey,
} from '../lib/crypto';

function makeSyntheticKeyBase64(fillByte: number): string {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = (fillByte + i * 17) & 0xff;
  }
  return Buffer.from(bytes).toString('base64');
}

const KEY_A = makeSyntheticKeyBase64(0x11);
const KEY_B = makeSyntheticKeyBase64(0x22);
const CLIENT_ID_A = 'synthetic-client-id-alpha.apps.googleusercontent.com';
const CLIENT_ID_B = 'synthetic-client-id-beta.apps.googleusercontent.com';
const SAMPLE_TOKEN = 'synthetic-refresh-token-value-9876543210';

describe('calendar-auth crypto (AES-256-GCM)', () => {
  it('performs encrypt/decrypt round-trip accurately', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);
    expect(blob).toMatch(/^[A-Za-z0-9_-]+$/);

    const decrypted = await decryptRefreshToken(blob, KEY_A, CLIENT_ID_A);
    expect(decrypted).toBe(SAMPLE_TOKEN);
  });

  it('produces a different blob on every encryption (random 12-byte IV)', async () => {
    const blob1 = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);
    const blob2 = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);
    const blob3 = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);

    expect(blob1).not.toBe(blob2);
    expect(blob2).not.toBe(blob3);
    expect(blob1).not.toBe(blob3);

    expect(await decryptRefreshToken(blob1, KEY_A, CLIENT_ID_A)).toBe(SAMPLE_TOKEN);
    expect(await decryptRefreshToken(blob2, KEY_A, CLIENT_ID_A)).toBe(SAMPLE_TOKEN);
    expect(await decryptRefreshToken(blob3, KEY_A, CLIENT_ID_A)).toBe(SAMPLE_TOKEN);
  });

  it('does not expose plaintext token inside the encrypted blob', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);
    const b64Token = Buffer.from(SAMPLE_TOKEN, 'utf8').toString('base64url');

    expect(blob).not.toContain(SAMPLE_TOKEN);
    expect(blob).not.toContain('synthetic-refresh');
    expect(blob).not.toContain(b64Token);
  });

  it('fails with CryptoError when decrypting with the wrong key', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);

    await expect(
      decryptRefreshToken(blob, KEY_B, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);
  });

  it('fails with CryptoError when clientId (AAD) differs', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);

    await expect(
      decryptRefreshToken(blob, KEY_A, CLIENT_ID_B),
    ).rejects.toBeInstanceOf(CryptoError);
  });

  it('fails with CryptoError on corrupted or tampered blob bytes', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);
    const raw = Buffer.from(blob, 'base64url');

    // Flip a bit in the ciphertext/tag region
    const tampered = Buffer.from(raw);
    tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 0x01;
    const tamperedBlob = tampered.toString('base64url');

    await expect(
      decryptRefreshToken(tamperedBlob, KEY_A, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);

    // Flip a bit in the IV region
    const tamperedIv = Buffer.from(raw);
    tamperedIv[3] = (tamperedIv[3] ?? 0) ^ 0x80;
    await expect(
      decryptRefreshToken(tamperedIv.toString('base64url'), KEY_A, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);

    // Non-base64url characters
    await expect(
      decryptRefreshToken(`${blob}!!invalid`, KEY_A, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);
  });

  it('fails with CryptoError on truncated or empty blob', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);

    await expect(
      decryptRefreshToken(blob.slice(0, 12), KEY_A, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);

    await expect(
      decryptRefreshToken('', KEY_A, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);
  });

  it('fails with CryptoError(unsupported_version) when version byte is unknown', async () => {
    const blob = await encryptRefreshToken(SAMPLE_TOKEN, KEY_A, CLIENT_ID_A);
    const raw = Buffer.from(blob, 'base64url');
    expect(raw[0]).toBe(1);

    const wrongVersion = Buffer.from(raw);
    wrongVersion[0] = 2;

    try {
      await decryptRefreshToken(wrongVersion.toString('base64url'), KEY_A, CLIENT_ID_A);
      expect.unreachable('Should have thrown for unsupported version');
    } catch (err) {
      expect(err).toBeInstanceOf(CryptoError);
      expect((err as CryptoError).code).toBe('unsupported_version');
    }
  });

  it('validates encryption key format and 32-byte length strictly', async () => {
    const shortKey = Buffer.alloc(16, 1).toString('base64');
    expect(isValidEncKey(KEY_A)).toBe(true);
    expect(isValidEncKey(shortKey)).toBe(false);
    expect(isValidEncKey('not-valid-base64!!!')).toBe(false);
    expect(isValidEncKey(undefined)).toBe(false);

    await expect(
      encryptRefreshToken(SAMPLE_TOKEN, shortKey, CLIENT_ID_A),
    ).rejects.toBeInstanceOf(CryptoError);
  });
});
