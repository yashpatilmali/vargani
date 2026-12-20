// Redis connections. BullMQ needs maxRetriesPerRequest: null on its connections.
import { Redis } from 'ioredis';

export function createRedis(url: string): Redis {
  return new Redis(url, { maxRetriesPerRequest: null, enableReadyCheck: true });
}
