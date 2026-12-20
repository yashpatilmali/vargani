// One pino logger for the whole API. Personal data and secrets are redacted from every log line.
import { pino, type Logger } from 'pino';
import { getConfig } from '../config/env';

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-refresh-token"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.code',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.mobile',
];

function createLogger(): Logger {
  const config = getConfig();
  const usePretty = config.env === 'development';
  return pino({
    name: 'vargani-api',
    level: config.logLevel,
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    ...(usePretty
      ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:HH:MM:ss' } } }
      : {}),
  });
}

let instance: Logger | undefined;

/** The shared logger. Created lazily so tests can set the config first. */
export function getLogger(): Logger {
  instance ??= createLogger();
  return instance;
}
