// `pnpm db:memory`: a throwaway MongoDB replica set for trying Vargani without Docker.
// It listens on 127.0.0.1:27018 (the same URL as Docker Compose), loads the demo data, and keeps
// running until you press Ctrl+C. Data is lost when it stops. Leave REDIS_URL empty in .env meanwhile.
//
// Port 27018, not MongoDB's usual 27017, so a MongoDB already installed on the PC does not clash.
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { initConfig } from '../config/env';
import { connectMongo, disconnectMongo } from '../db/mongoose';
import { closeDeps, initDeps } from '../deps';
import { InlineQueueDriver } from '../queues/queues';
import { seedDemoData, seedLoginHelp } from '../seed/demo-data';

const port = Number(process.env.MEMORY_MONGO_PORT ?? 27018);
console.log(`Starting an in-memory MongoDB replica set on port ${port}...`);

const replSet = await MongoMemoryReplSet.create({
  replSet: { count: 1, name: 'rs0', storageEngine: 'wiredTiger' },
  instanceOpts: [{ port }],
});

// If the port was busy, the library silently picks another one. The API's .env expects this
// exact port, so stop with a clear message instead of serving on a port nobody uses.
const actualPort = Number(new URL(replSet.getUri()).port);
if (actualPort !== port) {
  await replSet.stop();
  console.error(
    `Port ${port} is already in use, so the in-memory MongoDB could not use it.\n` +
      `Stop whatever uses port ${port}, or run with MEMORY_MONGO_PORT=<free port> and set the same port in MONGODB_URI.`,
  );
  process.exit(1);
}

const uri = `mongodb://127.0.0.1:${port}/vargani?directConnection=true`;
const config = initConfig({ MONGODB_URI: uri, REDIS_URL: '' });
await connectMongo(uri);
initDeps(config, { redis: null, queues: new InlineQueueDriver(false) });
await seedDemoData((line) => console.log(`  - ${line}`));
await closeDeps();
await disconnectMongo();

console.log(`\nIn-memory MongoDB is ready at ${uri}`);
console.log('Now run "pnpm dev" in another terminal. Press Ctrl+C here to stop.\n');
console.log(seedLoginHelp());

async function stop() {
  await replSet.stop();
  process.exit(0);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
// Keep the process alive.
setInterval(() => undefined, 1 << 30);
