// MongoDB connection and global Mongoose settings.
import mongoose from 'mongoose';
import { getLogger } from '../lib/logger';

// Reject filters on fields that are not in the schema.
mongoose.set('strictQuery', true);
// Block NoSQL operator injection: an object like {"$ne": null} coming from a request is treated
// as a plain value. Our own code wraps real operators with mongoose.trusted() (see repositories).
mongoose.set('sanitizeFilter', true);
// Inside runInTransaction(), every query automatically uses the transaction's session.
mongoose.set('transactionAsyncLocalStorage', true);

/**
 * Connects and checks that MongoDB runs as a replica set.
 * Multi-document transactions (receipt numbers, stats) do not work on a standalone server.
 */
export async function connectMongo(uri: string, options: { dbName?: string } = {}): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000, dbName: options.dbName });
  const hello = (await mongoose.connection.db!.admin().command({ hello: 1 })) as { setName?: string };
  if (!hello.setName) {
    await mongoose.disconnect();
    throw new Error(
      `The MongoDB at MONGODB_URI is a standalone server, not a replica set (transactions need one). ` +
        `Start the project's database with "docker compose up -d" or "pnpm db:memory" (both use port 27018). ` +
        `If MongoDB is also installed on this PC, check that MONGODB_URI does not point at it.`,
    );
  }
  getLogger().info({ replicaSet: hello.setName, db: mongoose.connection.name }, 'MongoDB connected');
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}

/** Creates or updates every index declared in the models. Safe to run on every deploy. */
export async function syncAllIndexes(): Promise<void> {
  for (const model of Object.values(mongoose.models)) {
    await model.syncIndexes();
  }
}
