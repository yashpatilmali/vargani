// A tiny key-value store with expiry, used for OTPs, resend cooldowns and staff MFA steps.
// Redis in normal use. The in-memory version exists for tests and for trying the API
// without Docker; it is refused in production (config/env.ts requires REDIS_URL).
import type { Redis } from 'ioredis';

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  /** Sets only if the key does not exist. Returns true when it was set. */
  setIfAbsent(key: string, value: string, ttlSec: number): Promise<boolean>;
  /** Seconds until the key expires, or 0 when it does not exist. */
  ttl(key: string): Promise<number>;
  del(key: string): Promise<void>;
}

export class RedisKeyValueStore implements KeyValueStore {
  constructor(private readonly redis: Redis) {}

  get(key: string) {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlSec: number) {
    await this.redis.set(key, value, 'EX', ttlSec);
  }

  async setIfAbsent(key: string, value: string, ttlSec: number) {
    return (await this.redis.set(key, value, 'EX', ttlSec, 'NX')) === 'OK';
  }

  async ttl(key: string) {
    return Math.max(0, await this.redis.ttl(key));
  }

  async del(key: string) {
    await this.redis.del(key);
  }
}

export class MemoryKeyValueStore implements KeyValueStore {
  private readonly items = new Map<string, { value: string; expiresAt: number }>();

  private live(key: string) {
    const item = this.items.get(key);
    if (item && item.expiresAt <= Date.now()) {
      this.items.delete(key);
      return undefined;
    }
    return item;
  }

  async get(key: string) {
    return this.live(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSec: number) {
    this.items.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });
  }

  async setIfAbsent(key: string, value: string, ttlSec: number) {
    if (this.live(key)) return false;
    await this.set(key, value, ttlSec);
    return true;
  }

  async ttl(key: string) {
    const item = this.live(key);
    return item ? Math.ceil((item.expiresAt - Date.now()) / 1000) : 0;
  }

  async del(key: string) {
    this.items.delete(key);
  }
}
