// The API's shared services, created once at startup. Tests replace parts of it
// (for example the OTP provider) by passing overrides to initDeps().
import type { Redis } from 'ioredis';
import type { Config } from './config/env';
import { MemoryKeyValueStore, RedisKeyValueStore, type KeyValueStore } from './infra/kv';
import { createLimiters, type Limiters } from './infra/rate-limit';
import { createRedis } from './infra/redis';
import { TurnstileVerifier, type CaptchaVerifier } from './providers/captcha/turnstile';
import { ConsoleOtpProvider } from './providers/otp/console-otp.provider';
import type { OtpProvider } from './providers/otp/otp-provider';
import { BullQueueDriver, InlineQueueDriver, type QueueDriver } from './queues/queues';
import { RecordingRealtimeEmitter, type RealtimeEmitter } from './realtime/emitter';

export interface Deps {
  config: Config;
  /** Null when REDIS_URL is empty (development and tests only). */
  redis: Redis | null;
  kv: KeyValueStore;
  limiters: Limiters;
  otpProvider: OtpProvider;
  captcha: CaptchaVerifier;
  queues: QueueDriver;
  /** Replaced by the Socket.IO emitter once the HTTP server starts. */
  realtime: RealtimeEmitter;
}

let deps: Deps | undefined;

export function initDeps(config: Config, overrides: Partial<Deps> = {}): Deps {
  const redis = overrides.redis !== undefined ? overrides.redis : config.redisUrl ? createRedis(config.redisUrl) : null;
  deps = {
    config,
    redis,
    kv: redis ? new RedisKeyValueStore(redis) : new MemoryKeyValueStore(),
    limiters: createLimiters(redis),
    otpProvider: new ConsoleOtpProvider(),
    captcha: new TurnstileVerifier(config.turnstileSecret),
    queues: redis ? new BullQueueDriver(redis) : new InlineQueueDriver(),
    realtime: new RecordingRealtimeEmitter(),
    ...overrides,
  };
  return deps;
}

export function getDeps(): Deps {
  if (!deps) throw new Error('initDeps() has not been called');
  return deps;
}

export async function closeDeps(): Promise<void> {
  if (!deps) return;
  await deps.queues.close();
  if (deps.redis) deps.redis.disconnect();
  deps = undefined;
}
