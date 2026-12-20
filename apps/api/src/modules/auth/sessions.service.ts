// Rotating refresh tokens.
//
// - Only a SHA-256 hash of each token is stored.
// - Every refresh marks the old session revoked and issues a new token in the same family.
// - If an old (already rotated) token shows up again later, someone may have stolen it,
//   so the whole family is revoked and the user must log in again.
// - Two browser tabs refreshing at the same moment is normal, not theft: within RACE_WINDOW_MS
//   the second call gets REFRESH_RETRY and simply retries with the newer cookie.
import type { Types } from 'mongoose';
import { randomToken, sha256 } from '../../lib/crypto';
import { getLogger } from '../../lib/logger';
import { SessionModel, type SessionDoc } from '../../models';

const RACE_WINDOW_MS = 30_000;

export interface SessionMeta {
  client: 'WEB' | 'ADMIN' | 'MOBILE';
  ip?: string;
  userAgent?: string;
}

type SubjectType = 'USER' | 'STAFF';

export async function createSession(
  subjectType: SubjectType,
  subjectId: Types.ObjectId,
  meta: SessionMeta,
  ttlMs: number,
  familyId: string = randomToken(16),
): Promise<{ rawToken: string; session: SessionDoc }> {
  const rawToken = randomToken(32);
  const session = await SessionModel.create({
    subjectType,
    subjectId,
    client: meta.client,
    familyId,
    tokenHash: sha256(rawToken),
    expiresAt: new Date(Date.now() + ttlMs),
    ip: meta.ip ?? '',
    userAgent: (meta.userAgent ?? '').slice(0, 500),
  });
  return { rawToken, session };
}

export type RotateResult =
  | { ok: true; rawToken: string; session: SessionDoc }
  | { ok: false; code: 'SESSION_EXPIRED' | 'REFRESH_RETRY' };

export async function rotateSession(
  rawToken: string,
  subjectType: SubjectType,
  meta: SessionMeta,
  ttlMs: number,
): Promise<RotateResult> {
  const current = await SessionModel.findOne({ tokenHash: sha256(rawToken), subjectType }).exec();
  if (!current) return { ok: false, code: 'SESSION_EXPIRED' };

  if (current.revokedAt) {
    const justRotated = current.replacedByHash && Date.now() - current.revokedAt.getTime() < RACE_WINDOW_MS;
    if (justRotated) return { ok: false, code: 'REFRESH_RETRY' };
    await revokeFamily(current.familyId);
    getLogger().warn({ familyId: current.familyId, subjectType }, 'refresh token reuse detected; session family revoked');
    return { ok: false, code: 'SESSION_EXPIRED' };
  }

  if (current.expiresAt.getTime() <= Date.now()) return { ok: false, code: 'SESSION_EXPIRED' };

  const nextToken = randomToken(32);
  // Claim the old session atomically, so two parallel refreshes cannot both succeed.
  const claimed = await SessionModel.findOneAndUpdate(
    { _id: current._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedByHash: sha256(nextToken) } },
  ).exec();
  if (!claimed) return { ok: false, code: 'REFRESH_RETRY' };

  const session = await SessionModel.create({
    subjectType,
    subjectId: current.subjectId,
    client: meta.client,
    familyId: current.familyId,
    tokenHash: sha256(nextToken),
    expiresAt: new Date(Date.now() + ttlMs),
    ip: meta.ip ?? '',
    userAgent: (meta.userAgent ?? '').slice(0, 500),
  });
  return { ok: true, rawToken: nextToken, session };
}

/** Logs out one device. */
export async function revokeSession(rawToken: string): Promise<void> {
  await SessionModel.updateOne({ tokenHash: sha256(rawToken), revokedAt: null }, { $set: { revokedAt: new Date() } }).exec();
}

export async function revokeFamily(familyId: string): Promise<void> {
  await SessionModel.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date() } }).exec();
}
