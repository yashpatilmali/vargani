import { beforeAll, describe, expect, it } from 'vitest';
import { initConfig } from '../src/config/env';
import { decryptSecret, encryptSecret, publicId } from '../src/lib/crypto';
import { base32Decode, base32Encode, otpauthUrl, totpCode, verifyTotp } from '../src/lib/totp';

beforeAll(() => {
  initConfig({ NODE_ENV: 'test' });
});

describe('TOTP (RFC 6238 test vectors, SHA-1, 8 digits)', () => {
  // The RFC's secret is the ASCII text "12345678901234567890".
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  const vectors: Array<[number, string]> = [
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ];

  it.each(vectors)('time %i', (seconds, expected) => {
    expect(totpCode(secret, Math.floor(seconds / 30), 8)).toBe(expected);
  });

  it('accepts one step of drift and rejects replays', () => {
    const atMs = 1_700_000_000_000;
    const step = Math.floor(atMs / 30_000);
    const code = totpCode(secret, step - 1);
    expect(verifyTotp(secret, code, { atMs })).toBe(step - 1);
    expect(verifyTotp(secret, code, { atMs, lastUsedStep: step - 1 })).toBeNull();
    expect(verifyTotp(secret, '000000', { atMs })).toBeNull();
  });

  it('round-trips base32 and builds an otpauth URL', () => {
    const bytes = Buffer.from('vargani-secret');
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    expect(otpauthUrl('ABC', 'a@b.c', 'Vargani')).toContain('otpauth://totp/Vargani%3Aa%40b.c?secret=ABC');
  });
});

describe('secrets at rest', () => {
  it('encrypts with AES-256-GCM and detects tampering', () => {
    const sealed = encryptSecret('rzp_test_secret_value');
    expect(sealed).not.toContain('rzp_test_secret_value');
    expect(decryptSecret(sealed)).toBe('rzp_test_secret_value');
    const parts = sealed.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });

  it('makes unguessable public ids', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => publicId()));
    expect(ids.size).toBe(1000);
    expect([...ids][0]).toMatch(/^[0-9A-Za-z]{22}$/);
  });
});

describe('production configuration guard', () => {
  it('refuses development secrets in production', () => {
    expect(() => initConfig({ NODE_ENV: 'production' })).toThrow(/Unsafe production configuration/);
  });
});
