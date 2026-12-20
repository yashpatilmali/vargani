// `pnpm --filter @vargani/api e2e:stack`: the API for Playwright tests. Starts a fresh in-memory
// MongoDB replica set, loads the demo data, and serves the API on E2E_API_PORT (default 4100)
// with no Redis and a fixed OTP of 123456. Nothing here is used outside tests.
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { initConfig } from '../config/env';
import { connectMongo, disconnectMongo } from '../db/mongoose';
import { closeDeps, initDeps } from '../deps';
import { InlineQueueDriver } from '../queues/queues';
import { seedDemoData } from '../seed/demo-data';
import { startServer } from '../bootstrap';

const port = process.env.E2E_API_PORT ?? '4100';
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
const uri = `${replSet.getUri('vargani_e2e')}`;

const config = initConfig({
  NODE_ENV: 'development',
  MONGODB_URI: uri,
  REDIS_URL: '',
  PORT: port,
  DEV_FIXED_OTP: '123456',
  TURNSTILE_SECRET_KEY: '',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  CORS_ORIGINS: 'http://localhost:5273,http://localhost:5274',
});

await connectMongo(uri);
initDeps(config, { redis: null, queues: new InlineQueueDriver(false) });
await seedDemoData();
await closeDeps();
await disconnectMongo();

const server = await startServer(config);
console.log(`E2E API ready on http://localhost:${server.port}`);

async function stop() {
  await server.stop();
  await replSet.stop();
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
