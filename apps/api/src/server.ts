// Entry point of the API process: `pnpm dev` (watch mode) or `node dist/server.js`.
import { initConfig } from './config/env';
import { getLogger } from './lib/logger';
import { startServer } from './bootstrap';

const config = initConfig();
const server = await startServer(config);

async function shutdown(signal: string) {
  getLogger().info({ signal }, 'shutting down');
  await server.stop();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
