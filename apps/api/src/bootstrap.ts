// Starts everything the API process needs: MongoDB, Redis, the HTTP server, Socket.IO and,
// when WORKERS_IN_PROCESS is true, the background workers. Returns a function that stops it all.
import { createServer } from 'node:http';
import type { Config } from './config/env';
import { connectMongo, disconnectMongo } from './db/mongoose';
import { closeDeps, initDeps, type Deps } from './deps';
import { getLogger } from './lib/logger';
import { runJob, startBullWorkers, startInlineSchedules } from './queues/jobs';
import { InlineQueueDriver } from './queues/queues';
import { SocketRealtimeEmitter } from './realtime/emitter';
import { attachSocketServer } from './realtime/socket';
import { createApp } from './app';

export interface RunningServer {
  port: number;
  deps: Deps;
  stop(): Promise<void>;
}

export async function startServer(config: Config): Promise<RunningServer> {
  const logger = getLogger();
  await connectMongo(config.mongoUri);
  const deps = initDeps(config);
  if (!deps.redis) logger.warn('REDIS_URL is empty: using in-memory OTP store, rate limits and inline jobs (development only)');

  const app = createApp(deps);
  const httpServer = createServer(app);
  const io = attachSocketServer(httpServer, deps);
  deps.realtime = new SocketRealtimeEmitter(io);

  let stopWorkers: () => Promise<void> | void = () => undefined;
  if (deps.queues instanceof InlineQueueDriver) {
    deps.queues.runner = runJob;
    stopWorkers = startInlineSchedules();
  } else if (config.workersInProcess && config.redisUrl) {
    stopWorkers = await startBullWorkers(config.redisUrl);
  }

  await new Promise<void>((resolve) => httpServer.listen(config.port, resolve));
  const address = httpServer.address();
  const port = typeof address === 'object' && address ? address.port : config.port;
  logger.info({ port }, `API listening on http://localhost:${port}`);

  return {
    port,
    deps,
    async stop() {
      await stopWorkers();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await closeDeps();
      await disconnectMongo();
    },
  };
}
