// `pnpm --filter @vargani/api db:indexes`: creates or updates every index declared in the models.
// Run it after deploying a version that changes indexes.
import '../models';
import { initConfig } from '../config/env';
import { connectMongo, disconnectMongo, syncAllIndexes } from '../db/mongoose';

const config = initConfig();
await connectMongo(config.mongoUri);
await syncAllIndexes();
console.log('Indexes are in sync.');
await disconnectMongo();
