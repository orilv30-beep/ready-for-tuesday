import { describe, expect, it } from 'vitest';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  createVapidAuthorizationHeader,
  encryptWebPushPayload,
} from '../src/webpush';

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

/**
 * Official test vector from RFC 8291 Section 5 & Appendix A
 * ("Message Encryption for Web Push", aes128gcm content coding).
 */
const RFC8291_VECTOR = {
  plaintext: 'When I grow up, I want to be a watermelon',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  expectedCek: 'oIhVW04MRdy2XN9CiKLxTg',
  expectedNonce: '4h_95klXJ5E_qnoN',
  expectedCiphertextPrefix: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrd',
};

describe('push-worker webpush (RFC 8291 & RFC 8292)', () => {
  it('matches RFC 8291 Appendix A test vector and decrypts cleanly with UA private key', async () => {
    const uaPublicBytes = base64UrlToBytes(RFC8291_VECTOR.uaPublic);
    const uaPrivateBytes = base64UrlToBytes(RFC8291_VECTOR.uaPrivate);
    const asPublicBytes = base64UrlToBytes(RFC8291_VECTOR.asPublic);
    const asPrivateBytes = base64UrlToBytes(RFC8291_VECTOR.asPrivate);
    const authSecretBytes = base64UrlToBytes(RFC8291_VECTOR.authSecret);
    const saltBytes = base64UrlToBytes(RFC8291_VECTOR.salt);

    const encrypted = await encryptWebPushPayload({
      plaintext: TEXT_ENCODER.encode(RFC8291_VECTOR.plaintext),
      uaPublicKeyBytes: uaPublicBytes,
      authSecretBytes,
      salt: saltBytes,
      ephemeralKeyPair: {
        privateKeyBytes: asPrivateBytes,
        publicKeyBytes: asPublicBytes,
      },
      recordSize: 4096,
    });

    expect(bytesToBase64Url(encrypted.cek)).toBe(RFC8291_VECTOR.expectedCek);
    expect(bytesToBase64Url(encrypted.nonce)).toBe(RFC8291_VECTOR.expectedNonce);

    // Header: 16B salt + 4B rs (4096) + 1B idlen (65) + 65B as_public = 86 bytes
    expect(encrypted.body.byteLength).toBe(86 + 41 + 1 + 16);
    expect(bytesToBase64Url(encrypted.body.subarray(0, 16))).toBe(
      RFC8291_VECTOR.salt,
    );
    const view = new DataView(
      encrypted.body.buffer,
      encrypted.body.byteOffset,
      encrypted.body.byteLength,
    );
    expect(view.getUint32(16, false)).toBe(4096);
    expect(encrypted.body[20]).toBe(65);
    expect(bytesToBase64Url(encrypted.body.subarray(21, 86))).toBe(
      RFC8291_VECTOR.asPublic,
    );

    const ciphertextBytes = encrypted.body.subarray(86);
    expect(bytesToBase64Url(ciphertextBytes).startsWith(
      RFC8291_VECTOR.expectedCiphertextPrefix,
    )).toBe(true);

    // Independent decryption using UA private key to prove full end-to-end RFC 8291 compliance
    const uaPrivCryptoKey = await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'EC',
        crv: 'P-256',
        x: bytesToBase64Url(uaPublicBytes.subarray(1, 33)),
        y: bytesToBase64Url(uaPublicBytes.subarray(33, 65)),
        d: bytesToBase64Url(uaPrivateBytes),
        ext: true,
      },
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits'],
    );
    const asPubCryptoKey = await crypto.subtle.importKey(
      'raw',
      asPublicBytes,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const sharedSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: asPubCryptoKey },
        uaPrivCryptoKey,
        256,
      ),
    );
    expect(sharedSecret.byteLength).toBe(32);

    const cekKey = await crypto.subtle.importKey(
      'raw',
      encrypted.cek,
      { name: 'AES-GCM' },
      false,
      ['decrypt'],
    );
    const decryptedPadded = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: encrypted.nonce, tagLength: 128 },
        cekKey,
        ciphertextBytes,
      ),
    );
    expect(decryptedPadded[decryptedPadded.byteLength - 1]).toBe(0x02);
    expect(
      TEXT_DECODER.decode(
        decryptedPadded.subarray(0, decryptedPadded.byteLength - 1),
      ),
    ).toBe(RFC8291_VECTOR.plaintext);
  });

  it('creates a valid ES256 VAPID JWT whose raw r||s signature verifies with WebCrypto', async () => {
    const keyPair = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;
    const rawPub = new Uint8Array(
      await crypto.subtle.exportKey('raw', keyPair.publicKey),
    );
    const privJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
    const vapidPublicKey = bytesToBase64Url(rawPub);
    const vapidPrivateKey = privJwk.d!;

    const nowMs = 1_760_000_000_000;
    const { jwt, authorization } = await createVapidAuthorizationHeader({
      endpoint: 'https://web.push.apple.com/QBS123456789',
      vapidPublicKey,
      vapidPrivateKey,
      vapidSubject: 'mailto:owner@example.com',
      nowMs,
      ttlSeconds: 3600,
    });

    expect(authorization).toBe(`vapid t=${jwt}, k=${vapidPublicKey}`);

    const parts = jwt.split('.');
    expect(parts).toHaveLength(3);
    const [headerB64, payloadB64, sigB64] = parts as [string, string, string];

    const header = JSON.parse(
      TEXT_DECODER.decode(base64UrlToBytes(headerB64)),
    ) as Record<string, unknown>;
    const payload = JSON.parse(
      TEXT_DECODER.decode(base64UrlToBytes(payloadB64)),
    ) as Record<string, unknown>;

    expect(header).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(payload).toEqual({
      aud: 'https://web.push.apple.com',
      exp: Math.floor(nowMs / 1000) + 3600,
      sub: 'mailto:owner@example.com',
    });

    const sigBytes = base64UrlToBytes(sigB64);
    expect(sigBytes.byteLength).toBe(64);

    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      keyPair.publicKey,
      sigBytes,
      TEXT_ENCODER.encode(`${headerB64}.${payloadB64}`),
    );
    expect(verified).toBe(true);
  });
});
