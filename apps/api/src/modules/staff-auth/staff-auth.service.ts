// Staff login: email + password (argon2id), then a TOTP code from an authenticator app.
//
// Step 1 (password) returns a short-lived mfaToken, never a session.
// Step 2 either enrolls TOTP (first login: QR code, then a code, then 8 backup codes)
// or verifies a TOTP or backup code. Only then is a session issued.
import { hash, verify } from '@node-rs/argon2';
import { trusted, type Types } from 'mongoose';
import QRCode from 'qrcode';
import type { StaffAuthResponse, StaffLoginStep, StaffProfile, TotpSetupResponse } from '@vargani/shared';
import { getDeps } from '../../deps';
import { consumeOrThrow } from '../../infra/rate-limit';
import { decryptSecret, encryptSecret, randomToken, sha256 } from '../../lib/crypto';
import { AppError, unauthorized } from '../../lib/errors';
import { generateTotpSecret, otpauthUrl, verifyTotp } from '../../lib/totp';
import { StaffUserModel, type StaffUserDoc } from '../../models';
import { writeAudit } from '../audit/audit.service';
import { createSession, rotateSession, type SessionMeta } from '../auth/sessions.service';
import { accessTtlSeconds, signAccessToken } from '../auth/tokens';

const MFA_TTL_SEC = 5 * 60;
const MFA_MAX_FAILURES = 5;
const LOCK_AFTER_FAILURES = 5;
const LOCK_MINUTES = 15;
const BACKUP_CODE_COUNT = 8;
const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike characters

const mfaKey = (token: string) => `mfa:${token}`;
const mfaFailKey = (token: string) => `mfa-fail:${token}`;
const refreshTtlMs = () => getDeps().config.staffRefreshTtlHours * 60 * 60 * 1000;

/** Hashes a password with argon2id (library defaults follow current OWASP guidance). */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

// Used when the email is unknown, so a wrong email takes as long as a wrong password.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hash('not-a-real-password'));

export function toStaffProfile(staff: StaffUserDoc): StaffProfile {
  return { id: staff.id, email: staff.email, name: staff.name, role: staff.role, preferredLang: staff.preferredLang };
}

const staffActor = (staff: StaffUserDoc) => ({ type: 'STAFF' as const, id: staff._id, name: staff.name, role: staff.role });

export async function staffPasswordStep(email: string, password: string, ip?: string): Promise<StaffLoginStep> {
  const { kv, limiters } = getDeps();
  await consumeOrThrow(limiters.staffLoginPerIp, ip ?? 'unknown');

  const staff = await StaffUserModel.findOne({ email }).exec();
  if (!staff || staff.status !== 'ACTIVE' || !staff.passwordHash) {
    await verify(await getDummyHash(), password).catch(() => false);
    throw new AppError(401, 'INVALID_CREDENTIALS');
  }
  if (staff.lockedUntil && staff.lockedUntil.getTime() > Date.now()) throw new AppError(423, 'ACCOUNT_LOCKED');

  if (!(await verify(staff.passwordHash, password))) {
    staff.failedLogins += 1;
    if (staff.failedLogins >= LOCK_AFTER_FAILURES) {
      staff.lockedUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
      staff.failedLogins = 0;
    }
    await staff.save();
    await writeAudit({ actor: staffActor(staff), action: 'staff.login_failed', meta: { ip } });
    throw new AppError(401, 'INVALID_CREDENTIALS');
  }

  staff.failedLogins = 0;
  staff.lockedUntil = undefined;
  await staff.save();

  const step = staff.totp.enabledAt ? 'verify' : 'enroll';
  const mfaToken = randomToken(32);
  await kv.set(mfaKey(mfaToken), JSON.stringify({ staffId: staff.id, step }), MFA_TTL_SEC);
  return { step, mfaToken };
}

async function staffForMfa(mfaToken: string, expectedStep: 'enroll' | 'verify'): Promise<StaffUserDoc> {
  const stored = await getDeps().kv.get(mfaKey(mfaToken));
  if (!stored) throw unauthorized('MFA_EXPIRED');
  const { staffId, step } = JSON.parse(stored) as { staffId: string; step: string };
  if (step !== expectedStep) throw unauthorized('MFA_EXPIRED');
  const staff = await StaffUserModel.findById(staffId).exec();
  if (!staff || staff.status !== 'ACTIVE') throw unauthorized('MFA_EXPIRED');
  return staff;
}

/** Counts wrong codes for one mfaToken; after 5 the token is cancelled. */
async function recordMfaFailure(mfaToken: string): Promise<never> {
  const { kv } = getDeps();
  const failures = Number((await kv.get(mfaFailKey(mfaToken))) ?? '0') + 1;
  if (failures >= MFA_MAX_FAILURES) {
    await kv.del(mfaKey(mfaToken));
    throw unauthorized('MFA_EXPIRED');
  }
  await kv.set(mfaFailKey(mfaToken), String(failures), MFA_TTL_SEC);
  throw unauthorized('MFA_INVALID');
}

export async function startTotpEnrollment(mfaToken: string): Promise<TotpSetupResponse> {
  const staff = await staffForMfa(mfaToken, 'enroll');
  const secret = generateTotpSecret();
  staff.totp.pendingSecretEnc = encryptSecret(secret);
  await staff.save();
  const url = otpauthUrl(secret, staff.email, getDeps().config.appName);
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 240 });
  return { otpauthUrl: url, qrDataUrl, secret };
}

function makeBackupCodes(): string[] {
  return Array.from({ length: BACKUP_CODE_COUNT }, () => {
    const bytes = Buffer.from(randomToken(8), 'base64url');
    const chars = [...bytes].slice(0, 8).map((b) => BACKUP_ALPHABET[b % BACKUP_ALPHABET.length]);
    return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
  });
}

export interface StaffSession extends StaffAuthResponse {
  refreshToken: string;
  refreshTtlMs: number;
}

export async function completeTotpEnrollment(mfaToken: string, code: string, meta: SessionMeta): Promise<StaffSession> {
  const staff = await staffForMfa(mfaToken, 'enroll');
  if (!staff.totp.pendingSecretEnc) throw unauthorized('MFA_EXPIRED');

  const step = verifyTotp(decryptSecret(staff.totp.pendingSecretEnc), code);
  if (step === null) return recordMfaFailure(mfaToken);

  const backupCodes = makeBackupCodes();
  staff.totp.secretEnc = staff.totp.pendingSecretEnc;
  staff.totp.pendingSecretEnc = '';
  staff.totp.enabledAt = new Date();
  staff.totp.lastUsedStep = step;
  staff.backupCodeHashes = backupCodes.map((c) => sha256(c));
  staff.lastLoginAt = new Date();
  await staff.save();
  await getDeps().kv.del(mfaKey(mfaToken));
  await writeAudit({ actor: staffActor(staff), action: 'staff.totp_enabled', meta: { ip: meta.ip } });
  return issueStaffSession(staff, meta, backupCodes);
}

export async function verifyStaffMfa(mfaToken: string, code: string, meta: SessionMeta): Promise<StaffSession> {
  const staff = await staffForMfa(mfaToken, 'verify');

  if (/^\d{6}$/.test(code)) {
    const step = verifyTotp(decryptSecret(staff.totp.secretEnc), code, { lastUsedStep: staff.totp.lastUsedStep });
    if (step === null) return recordMfaFailure(mfaToken);
    // Store the step atomically so the same code cannot be used twice, even in parallel.
    const claimed = await StaffUserModel.updateOne(
      { _id: staff._id, $or: [{ 'totp.lastUsedStep': null }, { 'totp.lastUsedStep': trusted({ $lt: step }) }] },
      { $set: { 'totp.lastUsedStep': step, lastLoginAt: new Date() } },
    ).exec();
    if (claimed.modifiedCount !== 1) return recordMfaFailure(mfaToken);
  } else {
    const removed = await StaffUserModel.updateOne(
      { _id: staff._id, backupCodeHashes: sha256(code) },
      { $pull: { backupCodeHashes: sha256(code) }, $set: { lastLoginAt: new Date() } },
    ).exec();
    if (removed.modifiedCount !== 1) return recordMfaFailure(mfaToken);
    await writeAudit({ actor: staffActor(staff), action: 'staff.backup_code_used', meta: { ip: meta.ip } });
  }

  await getDeps().kv.del(mfaKey(mfaToken));
  await writeAudit({ actor: staffActor(staff), action: 'staff.login', meta: { ip: meta.ip, userAgent: meta.userAgent } });
  return issueStaffSession(staff, meta);
}

async function issueStaffSession(staff: StaffUserDoc, meta: SessionMeta, backupCodes?: string[]): Promise<StaffSession> {
  const ttlMs = refreshTtlMs();
  const { rawToken, session } = await createSession('STAFF', staff._id, meta, ttlMs);
  const accessToken = await signAccessToken('staff', { sub: staff.id, sid: session.id, role: staff.role });
  return {
    accessToken,
    expiresInSec: accessTtlSeconds(),
    staff: toStaffProfile(staff),
    ...(backupCodes ? { backupCodes } : {}),
    refreshToken: rawToken,
    refreshTtlMs: ttlMs,
  };
}

export async function refreshStaffSession(rawToken: string, meta: SessionMeta): Promise<StaffSession> {
  const ttlMs = refreshTtlMs();
  const result = await rotateSession(rawToken, 'STAFF', meta, ttlMs);
  if (!result.ok) {
    throw result.code === 'REFRESH_RETRY' ? new AppError(409, 'REFRESH_RETRY') : unauthorized('SESSION_EXPIRED');
  }
  const staff = await StaffUserModel.findById(result.session.subjectId).exec();
  if (!staff || staff.status !== 'ACTIVE') throw unauthorized('SESSION_EXPIRED');
  const accessToken = await signAccessToken('staff', { sub: staff.id, sid: result.session.id, role: staff.role });
  return {
    accessToken,
    expiresInSec: accessTtlSeconds(),
    staff: toStaffProfile(staff),
    refreshToken: result.rawToken,
    refreshTtlMs: ttlMs,
  };
}

export async function getStaffProfile(staffId: Types.ObjectId | string): Promise<StaffProfile> {
  const staff = await StaffUserModel.findById(staffId).exec();
  if (!staff || staff.status !== 'ACTIVE') throw unauthorized();
  return toStaffProfile(staff);
}
