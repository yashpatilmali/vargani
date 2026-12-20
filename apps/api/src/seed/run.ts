// `pnpm seed`: wipes the development database and loads the demo data.
// Refuses to run when NODE_ENV=production.
import mongoose from 'mongoose';
import { formatINR } from '@vargani/shared';
import { initConfig } from '../config/env';
import { connectMongo, disconnectMongo } from '../db/mongoose';
import { closeDeps, initDeps } from '../deps';
import { InlineQueueDriver } from '../queues/queues';
import { seedDemoData, seedLoginHelp } from './demo-data';

const config = initConfig();
if (config.isProduction) {
  throw new Error('Refusing to seed a production database.');
}

await connectMongo(config.mongoUri);
console.log(`Resetting database "${mongoose.connection.name}"...`);
await mongoose.connection.dropDatabase();

// No Redis needed: jobs are recorded, not run, and nothing is sent.
initDeps(config, { redis: null, queues: new InlineQueueDriver(false) });
const summary = await seedDemoData((line) => console.log(`  - ${line}`));

console.log('\nSeeded:');
for (const mandal of summary.mandals) {
  console.log(`  ${mandal.name} (/m/${mandal.slug}): ${mandal.donations} donations, net ${formatINR(mandal.netPaise)}`);
}
console.log(`\n${seedLoginHelp()}\n`);

await closeDeps();
await disconnectMongo();
