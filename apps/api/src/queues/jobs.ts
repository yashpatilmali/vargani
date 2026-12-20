// Which code handles which queue, and which jobs repeat on a schedule.
import { Queue, Worker } from 'bullmq';
import { createRedis } from '../infra/redis';
import { getLogger } from '../lib/logger';
import { processMaintenanceJob } from '../modules/maintenance/maintenance.jobs';
import { processNotificationJob } from '../modules/notifications/notification.jobs';
import type { JobRunner, QueueName } from './queues';

export const runJob: JobRunner = async (queue, job) => {
  switch (queue) {
    case 'notifications':
      return processNotificationJob(job);
    case 'maintenance':
      return processMaintenanceJob(job);
    default:
      // payment-events, reconciliation and plan-expiry processors arrive in Phases 2, 3 and 7.
      getLogger().warn({ queue, job: job.name }, 'no processor for this queue yet');
  }
};

/** Repeating jobs (times in IST are added with the reconciliation and plan-expiry jobs). */
export const SCHEDULES: Array<{ queue: QueueName; name: string; everyMs: number }> = [
  { queue: 'maintenance', name: 'sweep-notifications', everyMs: 2 * 60 * 1000 },
  { queue: 'maintenance', name: 'expire-pending', everyMs: 2 * 60 * 1000 },
];

const CONCURRENCY: Partial<Record<QueueName, number>> = { notifications: 10, 'payment-events': 5, maintenance: 1 };

/** Starts BullMQ workers for every queue with a processor, and registers the schedules. */
export async function startBullWorkers(redisUrl: string): Promise<() => Promise<void>> {
  const queueNames: QueueName[] = ['notifications', 'maintenance'];
  const workers = queueNames.map(
    (name) =>
      new Worker(name, async (job) => runJob(name, { name: job.name, data: job.data as Record<string, unknown> }), {
        connection: createRedis(redisUrl),
        concurrency: CONCURRENCY[name] ?? 1,
      }),
  );
  for (const worker of workers) {
    worker.on('failed', (job, error) => getLogger().error({ err: error, queue: worker.name, job: job?.name }, 'job failed'));
  }

  const scheduleQueues = new Map<QueueName, Queue>();
  for (const schedule of SCHEDULES) {
    let queue = scheduleQueues.get(schedule.queue);
    if (!queue) {
      queue = new Queue(schedule.queue, { connection: createRedis(redisUrl) });
      scheduleQueues.set(schedule.queue, queue);
    }
    await queue.upsertJobScheduler(schedule.name, { every: schedule.everyMs }, { name: schedule.name });
  }
  getLogger().info({ queues: queueNames }, 'background workers started');

  return async () => {
    await Promise.all(workers.map((w) => w.close()));
    await Promise.all([...scheduleQueues.values()].map((q) => q.close()));
  };
}

/** Without Redis (development only): run the schedules with timers in this process. */
export function startInlineSchedules(): () => void {
  const timers = SCHEDULES.map((schedule) =>
    setInterval(() => {
      runJob(schedule.queue, { name: schedule.name, data: {} }).catch((error) =>
        getLogger().error({ err: error, job: schedule.name }, 'scheduled job failed'),
      );
    }, schedule.everyMs).unref(),
  );
  return () => timers.forEach(clearInterval);
}
