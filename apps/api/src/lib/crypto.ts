// Small crypto helpers built on node:crypto.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { getConfig } from '../config/env';

/** URL-safe random token, used for refresh tokens, MFA steps and webhook path keys. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Random numeric code such as an OTP. */
export function randomDigits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += String(randomInt(0, 10));
  return out;
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Unguessable public id, for example for receipt pages. 22 characters is about 130 bits. */
export function publicId(length = 22): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += BASE62[randomInt(0, 62)];
  return out;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function hmacSha256(key: string | Buffer, text: string | Buffer): string {
  return createHmac('sha256', key).update(text).digest('hex');
}

/** Compares two strings in constant time. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// ---------------------------------------------------------------------------
// Secrets at rest (gateway keys, TOTP secrets): AES-256-GCM.
// Stored as "keyId:iv:tag:ciphertext" so the key can be rotated later.
// ---------------------------------------------------------------------------
export function encryptSecret(plain: string): string {
  const { key, keyId } = getConfig().encryption;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [keyId, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join(':');
}

export function decryptSecret(payload: string): string {
  const { key, keyId } = getConfig().encryption;
  const [storedKeyId, iv, tag, ciphertext] = payload.split(':');
  if (!storedKeyId || !iv || !tag || !ciphertext) throw new Error('Malformed encrypted secret');
  if (storedKeyId !== keyId) throw new Error(`Secret was encrypted with unknown key "${storedKeyId}"`);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
}
