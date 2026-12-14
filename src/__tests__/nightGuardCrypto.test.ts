import { describe, expect, it } from 'vitest';
import { cloneDefaultNightGuardSettings } from '../lib/constants';
import {
  generatePasswordSalt,
  hashNightGuardPassword,
  hasPartnerPassword,
  isValidSaltHex,
  isValidSha256Hex,
  sha256Hex,
  verifyNightGuardPassword,
} from '../lib/nightGuardCrypto';

describe('nightGuardCrypto', () => {
  it('computes exact NIST and UTF-8 SHA-256 digests', () => {
    expect(sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('שלום123')).toBe(
      '58aae4ea3206c2dd90e5571a19347e8e93a530e5baa145500a862f3b719a76de',
    );
  });

  it('generates valid 32-char lowercase hex salts and validates hex formats', () => {
    const saltA = generatePasswordSalt();
    const saltB = generatePasswordSalt();

    expect(saltA).toMatch(/^[0-9a-f]{32}$/);
    expect(saltB).toMatch(/^[0-9a-f]{32}$/);
    expect(saltA).not.toBe(saltB);

    expect(isValidSaltHex(saltA)).toBe(true);
    expect(isValidSaltHex('ABCDEF0123456789ABCDEF0123456789')).toBe(false);
    expect(isValidSaltHex('short')).toBe(false);
    expect(isValidSaltHex(null)).toBe(false);

    const hash = hashNightGuardPassword('MySecret!23', saltA);
    expect(isValidSha256Hex(hash)).toBe(true);
    expect(hash).toBe(sha256Hex(`${saltA}:MySecret!23`));
    expect(isValidSha256Hex('not-a-hash')).toBe(false);
    expect(isValidSha256Hex(null)).toBe(false);
  });

  it('detects whether partner password lock is configured validly', () => {
    const base = cloneDefaultNightGuardSettings();
    expect(hasPartnerPassword(base)).toBe(false);

    const salt = generatePasswordSalt();
    const hash = hashNightGuardPassword('סיסמה123!', salt);
    expect(
      hasPartnerPassword({
        ...base,
        override_password_salt: salt,
        override_password_hash: hash,
      }),
    ).toBe(true);

    expect(
      hasPartnerPassword({
        ...base,
        override_password_salt: 'bad-salt',
        override_password_hash: hash,
      }),
    ).toBe(false);

    expect(
      hasPartnerPassword({
        ...base,
        override_password_salt: salt,
        override_password_hash: 'bad-hash',
      }),
    ).toBe(false);
  });

  it('verifies valid ASCII and Hebrew passwords and rejects invalid ones safely', () => {
    const salt = generatePasswordSalt();
    const asciiHash = hashNightGuardPassword('MySecret!23', salt);
    const hebrewHash = hashNightGuardPassword('סיסמה123!', salt);

    expect(verifyNightGuardPassword('MySecret!23', salt, asciiHash)).toBe(true);
    expect(verifyNightGuardPassword('סיסמה123!', salt, hebrewHash)).toBe(true);

    expect(verifyNightGuardPassword('WrongPassword', salt, asciiHash)).toBe(false);
    expect(verifyNightGuardPassword('סיסמה123', salt, hebrewHash)).toBe(false);
    expect(verifyNightGuardPassword('', salt, asciiHash)).toBe(false);
    expect(verifyNightGuardPassword('MySecret!23', null, asciiHash)).toBe(false);
    expect(verifyNightGuardPassword('MySecret!23', salt, null)).toBe(false);
    expect(verifyNightGuardPassword('MySecret!23', 'invalid', asciiHash)).toBe(
      false,
    );
    expect(verifyNightGuardPassword('MySecret!23', salt, 'invalid')).toBe(
      false,
    );
  });
});
