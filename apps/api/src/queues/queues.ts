// Background job queues (BullMQ on Redis).
//
// Without Redis (tests, or trying the API without Docker) an inline driver runs jobs in the
// same process right away. Production requires Redis (config/env.ts).
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { getLogger } from '../lib/logger';

export const QUEUES = {
  paymentEvents: 'payment-events',
  notifications: 'notifications',
  reconciliation: 'reconciliation',
  planExpiry: 'plan-expiry',
  maintenance: 'maintenance',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Retry policy per queue (docs/PLAN.md section 2.7). */
export const QUEUE_RETRIES: Record<QueueName, { attempts: number; backoffMs: number }> = {
  'payment-events': { attempts: 10, backoffMs: 5_000 },
  notifications: { attempts: 5, backoffMs: 30_000 },
  reconciliation: { attempts: 3, backoffMs: 60_000 },
  'plan-expiry': { attempts: 3, backoffMs: 60_000 },
  maintenance: { attempts: 1, backoffMs: 0 },
};

export interface JobOptions {
  /** Same jobId twice means one job: use it to make enqueueing idempotent. No ":" allowed. */
  jobId?: string;
  delayMs?: number;
}

export interface QueuedJob {
  queue: QueueName;
  name: string;
  data: Record<string, unknown>;
  opts: JobOptions;
}

export type JobRunner = (queue: QueueName, job: { name: string; data: Record<string, unknown> }) => Promise<void>;

export interface QueueDriver {
  add(queue: QueueName, name: string, data: Record<string, unknown>, opts?: JobOptions): Promise<void>;
  close(): Promise<void>;
}

export class BullQueueDriver implements QueueDriver {
  private readonly queues = new Map<QueueName, Queue>();

  constructor(private readonly connection: Redis) {}

  private queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, { connection: this.connection });
      this.queues.set(name, queue);
    }
    return queue;
  }

  async add(queue: QueueName, name: string, data: Record<string, unknown>, opts: JobOptions = {}) {
    const retry = QUEUE_RETRIES[queue];
    await this.queue(queue).add(name, data, {
      jobId: opts.jobId,
      delay: opts.delayMs,
      attempts: retry.attempts,
      backoff: retry.backoffMs ? { type: 'exponential', delay: retry.backoffMs } : undefined,
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  }

  async close() {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
  }
}

/**
 * Runs jobs immediately in this process. Remembers every job so tests can assert on them.
 * Set `runJobs` to false in tests that only want to see what was enqueued.
 */
export class InlineQueueDriver implements QueueDriver {
  readonly jobs: QueuedJob[] = [];
  private readonly seenIds = new Set<string>();
  runner?: JobRunner;

  constructor(private readonly runJobs = true) {}

  async add(queue: QueueName, name: string, data: Record<string, unknown>, opts: JobOptions = {}) {
    if (opts.jobId) {
      const key = `${queue}/${opts.jobId}`;
      if (this.seenIds.has(key)) return;
      this.seenIds.add(key);
    }
    this.jobs.push({ queue, name, data, opts });
    if (!this.runJobs || !this.runner) return;
    const runner = this.runner;
    setTimeout(() => {
      runner(queue, { name, data }).catch((error) => getLogger().error({ err: error, queue, name }, 'inline job failed'));
    }, opts.delayMs ?? 0).unref();
  }

  async close() {}
}
