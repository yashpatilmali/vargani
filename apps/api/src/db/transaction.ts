// Runs work in one MongoDB transaction and runs side effects only after it commits.
//
//   await runInTransaction(async (tx) => {
//     await Counter.findOneAndUpdate(...);
//     await Donation.updateOne(...);
//     tx.afterCommit(() => emitDonationConfirmed(donation));
//   });
//
// MongoDB retries the whole callback on a transient write conflict, so the callback must be
// safe to run more than once: no side effects inside it, only through tx.afterCommit().
import mongoose, { type ClientSession } from 'mongoose';
import { getLogger } from '../lib/logger';

export interface TxContext {
  session: ClientSession;
  /** Queue a side effect (socket event, job, email) to run once the transaction has committed. */
  afterCommit(callback: () => void | Promise<void>): void;
}

export async function runInTransaction<T>(work: (tx: TxContext) => Promise<T>): Promise<T> {
  let callbacks: Array<() => void | Promise<void>> = [];
  let result: T | undefined;

  await mongoose.connection.transaction(async (session) => {
    // A retry starts from scratch, so forget callbacks queued by the failed attempt.
    callbacks = [];
    result = await work({ session, afterCommit: (cb) => callbacks.push(cb) });
  });

  for (const callback of callbacks) {
    try {
      await callback();
    } catch (error) {
      // The data is already committed. A failed side effect is logged; sweepers retry
      // anything important (for example, receipt notifications still marked PENDING).
      getLogger().error({ err: error }, 'after-commit callback failed');
    }
  }
  return result as T;
}
