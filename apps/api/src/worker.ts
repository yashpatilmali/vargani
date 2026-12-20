// Entry point of the worker process in production: runs BullMQ jobs (notifications, sweepers,
// and later payment events, reconciliation and plan expiry). Realtime events go out through
// Redis to whichever API process holds the member's socket.
import { Emitter } from '@socket.io/redis-emitter';
import { initConfig } from './config/env';
import { connectMongo, disconnectMongo } from './db/mongoose';
import { closeDeps, initDeps } from './deps';
import { getLogger } from './lib/logger';
import { startBullWorkers } from './queues/jobs';
import { SocketRealtimeEmitter } from './realtime/emitter';

const config = initConfig();
if (!config.redisUrl) {
  throw new Error('The worker needs REDIS_URL. Without Redis, run only the API (it runs jobs inline in development).');
}
await connectMongo(config.mongoUri);
const deps = initDeps(config);
deps.realtime = new SocketRealtimeEmitter(new Emitter(deps.redis!.duplicate()));
const stopWorkers = await startBullWorkers(config.redisUrl);

async function shutdown(signal: string) {
  getLogger().info({ signal }, 'worker shutting down');
  await stopWorkers();
  await closeDeps();
  await disconnectMongo();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
