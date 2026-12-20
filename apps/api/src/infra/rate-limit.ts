// Redis-backed rate limiting (in memory when Redis is not configured, development only).
import type { RequestHandler } from 'express';
import type { Redis } from 'ioredis';
import { RateLimiterMemory, RateLimiterRedis, RateLimiterRes, type RateLimiterAbstract } from 'rate-limiter-flexible';
import { tooManyRequests } from '../lib/errors';

export interface LimiterOptions {
  keyPrefix: string;
  points: number;
  durationSec: number;
}

export function createLimiter(redis: Redis | null, options: LimiterOptions): RateLimiterAbstract {
  const base = { keyPrefix: `rl:${options.keyPrefix}`, points: options.points, duration: options.durationSec };
  return redis ? new RateLimiterRedis({ ...base, storeClient: redis }) : new RateLimiterMemory(base);
}

/** Uses one point for `key`, or throws a 429 RATE_LIMITED error with Retry-After details. */
export async function consumeOrThrow(limiter: RateLimiterAbstract, key: string): Promise<void> {
  try {
    await limiter.consume(key);
  } catch (error) {
    if (error instanceof RateLimiterRes) {
      throw tooManyRequests('RATE_LIMITED', Math.ceil(error.msBeforeNext / 1000));
    }
    throw error;
  }
}

/** Express middleware that limits by client IP (or another key). */
export function rateLimit(
  limiter: () => RateLimiterAbstract,
  keyOf: (req: Parameters<RequestHandler>[0]) => string = (req) => req.ip ?? 'unknown',
): RequestHandler {
  return async (req, _res, next) => {
    await consumeOrThrow(limiter(), keyOf(req));
    next();
  };
}

export interface Limiters {
  /** Every API request, per IP. */
  global: RateLimiterAbstract;
  /** OTP requests per mobile number. */
  otpPerMobile: RateLimiterAbstract;
  /** OTP requests per IP, against SMS-pumping fraud. */
  otpPerIp: RateLimiterAbstract;
  /** Staff password attempts per IP. */
  staffLoginPerIp: RateLimiterAbstract;
  /** Public donor-facing endpoints per IP. */
  publicPerIp: RateLimiterAbstract;
}

export function createLimiters(redis: Redis | null): Limiters {
  return {
    global: createLimiter(redis, { keyPrefix: 'global', points: 300, durationSec: 60 }),
    otpPerMobile: createLimiter(redis, { keyPrefix: 'otp-mobile', points: 5, durationSec: 15 * 60 }),
    otpPerIp: createLimiter(redis, { keyPrefix: 'otp-ip', points: 20, durationSec: 60 * 60 }),
    staffLoginPerIp: createLimiter(redis, { keyPrefix: 'staff-login-ip', points: 20, durationSec: 15 * 60 }),
    publicPerIp: createLimiter(redis, { keyPrefix: 'public-ip', points: 60, durationSec: 60 }),
  };
}
