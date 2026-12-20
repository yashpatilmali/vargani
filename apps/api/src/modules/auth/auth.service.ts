// Member login with mobile number + OTP.
//
// The OTP is stored as an HMAC (never the code itself) in Redis for 5 minutes, with at most
// 5 wrong tries. Requests are limited per mobile and per IP, need a 30-second gap, and pass a
// Turnstile check, because OTP endpoints are a target for SMS-cost fraud.
import type { Lang, MeResponse, MembershipSummary } from '@vargani/shared';
import { getDeps } from '../../deps';
import { consumeOrThrow } from '../../infra/rate-limit';
import { hmacSha256, randomDigits, safeEqual } from '../../lib/crypto';
import { AppError, forbidden, tooManyRequests, unauthorized } from '../../lib/errors';
import type { UserDoc } from '../../models';
import { mandalsRepo } from '../../repositories/mandals.repo';
import { membershipsRepo } from '../../repositories/memberships.repo';
import { usersRepo } from '../../repositories/users.repo';
import { createSession, rotateSession, type SessionMeta } from './sessions.service';
import { accessTtlSeconds, signAccessToken } from './tokens';

export const OTP_TTL_SEC = 5 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_GAP_SEC = 30;

const otpKey = (mobile: string) => `otp:login:${mobile}`;
const cooldownKey = (mobile: string) => `otp:cooldown:${mobile}`;
const hashOtp = (mobile: string, code: string) => hmacSha256(getDeps().config.encryption.key, `${mobile}:${code}`);
const refreshTtlMs = () => getDeps().config.memberRefreshTtlDays * 24 * 60 * 60 * 1000;

export async function requestLoginOtp(input: {
  mobile: string;
  turnstileToken?: string;
  ip?: string;
  lang: Lang;
}): Promise<{ resendAfterSec: number; expiresInSec: number }> {
  const { kv, limiters, captcha, otpProvider, config } = getDeps();

  if (!(await captcha.verify(input.turnstileToken, input.ip))) throw new AppError(400, 'CAPTCHA_FAILED');
  await consumeOrThrow(limiters.otpPerIp, input.ip ?? 'unknown');
  if (!(await kv.setIfAbsent(cooldownKey(input.mobile), '1', OTP_RESEND_GAP_SEC))) {
    throw tooManyRequests('OTP_COOLDOWN', await kv.ttl(cooldownKey(input.mobile)));
  }
  await consumeOrThrow(limiters.otpPerMobile, input.mobile);

  // DEV_FIXED_OTP makes every code the same in development. Production refuses to start with it.
  const code = config.otp.devFixedCode || randomDigits(6);
  await kv.set(otpKey(input.mobile), JSON.stringify({ hash: hashOtp(input.mobile, code), attempts: 0 }), OTP_TTL_SEC);
  await otpProvider.send(input.mobile, code, input.lang);
  return { resendAfterSec: OTP_RESEND_GAP_SEC, expiresInSec: OTP_TTL_SEC };
}

/** Checks the code and returns the user. Throws OTP_INVALID or OTP_TOO_MANY_ATTEMPTS. */
async function checkOtp(mobile: string, code: string): Promise<void> {
  const { kv } = getDeps();
  const key = otpKey(mobile);
  const stored = await kv.get(key);
  if (!stored) throw new AppError(400, 'OTP_INVALID');

  const entry = JSON.parse(stored) as { hash: string; attempts: number };
  if (safeEqual(entry.hash, hashOtp(mobile, code))) {
    await kv.del(key);
    return;
  }
  entry.attempts += 1;
  if (entry.attempts >= OTP_MAX_ATTEMPTS) {
    await kv.del(key);
    throw new AppError(429, 'OTP_TOO_MANY_ATTEMPTS');
  }
  await kv.set(key, JSON.stringify(entry), Math.max(1, await kv.ttl(key)));
  throw new AppError(400, 'OTP_INVALID');
}

export interface MemberSession extends MeResponse {
  accessToken: string;
  expiresInSec: number;
  refreshToken: string;
  refreshTtlMs: number;
}

export async function verifyLoginOtp(input: { mobile: string; code: string; meta: SessionMeta }): Promise<MemberSession> {
  await checkOtp(input.mobile, input.code);
  const user = await usersRepo.upsertOnLogin(input.mobile);
  if (user.status === 'BLOCKED') throw forbidden();
  await membershipsRepo.activateInvites(user._id);

  const ttlMs = refreshTtlMs();
  const { rawToken, session } = await createSession('USER', user._id, input.meta, ttlMs);
  const accessToken = await signAccessToken('member', { sub: user.id, sid: session.id });
  return { accessToken, expiresInSec: accessTtlSeconds(), refreshToken: rawToken, refreshTtlMs: ttlMs, ...(await buildMe(user)) };
}

export async function refreshMemberSession(rawToken: string, meta: SessionMeta): Promise<MemberSession> {
  const ttlMs = refreshTtlMs();
  const result = await rotateSession(rawToken, 'USER', meta, ttlMs);
  if (!result.ok) {
    throw result.code === 'REFRESH_RETRY' ? new AppError(409, 'REFRESH_RETRY') : unauthorized('SESSION_EXPIRED');
  }
  const user = await usersRepo.findById(result.session.subjectId);
  if (!user || user.status === 'BLOCKED') throw unauthorized('SESSION_EXPIRED');
  const accessToken = await signAccessToken('member', { sub: user.id, sid: result.session.id });
  return {
    accessToken,
    expiresInSec: accessTtlSeconds(),
    refreshToken: result.rawToken,
    refreshTtlMs: ttlMs,
    ...(await buildMe(user)),
  };
}

/** The logged-in member and every mandal they belong to. */
export async function buildMe(user: UserDoc): Promise<MeResponse> {
  const memberships = await membershipsRepo.listForUser(user._id);
  const mandals = await mandalsRepo.findManyByIds(memberships.map((m) => m.mandalId));
  const byId = new Map(mandals.map((m) => [m.id as string, m]));

  const summaries: MembershipSummary[] = [];
  for (const membership of memberships) {
    const mandal = byId.get(String(membership.mandalId));
    if (!mandal) continue;
    summaries.push({
      membershipId: membership.id,
      mandalId: mandal.id,
      role: membership.role,
      status: membership.status,
      mandal: { slug: mandal.slug, name: { deva: mandal.name.deva, en: mandal.name.en }, type: mandal.type, status: mandal.status },
    });
  }
  return {
    user: { id: user.id, mobile: user.mobile, name: user.name, preferredLang: user.preferredLang },
    memberships: summaries,
  };
}
