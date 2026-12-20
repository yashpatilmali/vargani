// Reads and validates environment variables once, at startup.
// Every variable is documented in the repo-root .env.example.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';

/** Development-only placeholder secrets. The API refuses to start in production with these. */
const DEV_SECRET_PLACEHOLDER = 'dev-only-insecure-secret-change-me-0123456789';
const DEV_ENCRYPTION_KEY = 'ZGV2LW9ubHktaW5zZWN1cmUta2V5LTMyLWJ5dGVzISE='; // 32 bytes, dev only
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');
const csv = z.string().transform((s) =>
  s
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean),
);
const base64Key32 = z.string().refine((v) => Buffer.from(v, 'base64').length === 32, {
  message: 'must be 32 bytes, base64-encoded',
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_NAME: z.string().min(1).default('Vargani'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  WORKERS_IN_PROCESS: bool.default(true),

  PUBLIC_WEB_URL: z.url().default('http://localhost:5173'),
  PUBLIC_ADMIN_URL: z.url().default('http://localhost:5174'),
  PUBLIC_API_URL: z.url().default('http://localhost:4000'),
  CORS_ORIGINS: csv.default(['http://localhost:5173', 'http://localhost:5174']),

  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27018/vargani?directConnection=true'),
  REDIS_URL: z.string().default(''),

  JWT_MEMBER_SECRET: z.string().min(32).default(`${DEV_SECRET_PLACEHOLDER}-member`),
  JWT_STAFF_SECRET: z.string().min(32).default(`${DEV_SECRET_PLACEHOLDER}-staff`),
  JWT_SUPPORT_SECRET: z.string().min(32).default(`${DEV_SECRET_PLACEHOLDER}-support`),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().min(1).max(60).default(15),
  MEMBER_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  STAFF_REFRESH_TTL_HOURS: z.coerce.number().int().min(1).max(72).default(12),
  COOKIE_SECURE: bool.default(false),

  OTP_PROVIDER: z.enum(['console']).default('console'),
  DEV_FIXED_OTP: z.string().regex(/^(\d{6})?$/, 'must be empty or 6 digits').default(''),

  DATA_ENCRYPTION_KEY: base64Key32.default(DEV_ENCRYPTION_KEY),
  DATA_ENCRYPTION_KEY_ID: z.string().min(1).default('k1'),

  TURNSTILE_SECRET_KEY: z.string().default(''),

  S3_ENDPOINT: z.string().default('http://127.0.0.1:8333'),
  S3_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string().default('vargani-private'),
  S3_ACCESS_KEY: z.string().default('vargani'),
  S3_SECRET_KEY: z.string().default('vargani-dev-secret'),
  S3_FORCE_PATH_STYLE: bool.default(true),

  SMTP_URL: z.string().default('smtp://127.0.0.1:1025'),
  EMAIL_FROM: z.string().default('Vargani <no-reply@vargani.local>'),
});

export type Env = z.infer<typeof envSchema>;

export interface Config {
  env: Env['NODE_ENV'];
  isProduction: boolean;
  isTest: boolean;
  appName: string;
  port: number;
  logLevel: Env['LOG_LEVEL'];
  trustProxy: number;
  workersInProcess: boolean;
  urls: { web: string; admin: string; api: string };
  corsOrigins: string[];
  mongoUri: string;
  /** Empty means "use in-memory fallbacks" (development and tests only). */
  redisUrl: string;
  jwt: { memberSecret: string; staffSecret: string; supportSecret: string; accessTtlMin: number };
  memberRefreshTtlDays: number;
  staffRefreshTtlHours: number;
  cookieSecure: boolean;
  otp: { provider: Env['OTP_PROVIDER']; devFixedCode: string };
  encryption: { key: Buffer; keyId: string };
  turnstileSecret: string;
  s3: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
    forcePathStyle: boolean;
  };
  smtpUrl: string;
  emailFrom: string;
}

/** Loads the repo-root .env (one file for every app). Variables already set in the environment win. */
function loadRootEnvFile(): void {
  let dir = process.cwd();
  for (let i = 0; i < 6; i += 1) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      const envPath = join(dir, '.env');
      if (existsSync(envPath)) process.loadEnvFile(envPath);
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

/** Refuses unsafe settings in production, so a missing variable can never ship. */
function assertProductionSafe(env: Env): void {
  const problems: string[] = [];
  for (const key of ['JWT_MEMBER_SECRET', 'JWT_STAFF_SECRET', 'JWT_SUPPORT_SECRET'] as const) {
    if (env[key].startsWith(DEV_SECRET_PLACEHOLDER)) problems.push(`${key} uses the development placeholder`);
  }
  if (new Set([env.JWT_MEMBER_SECRET, env.JWT_STAFF_SECRET, env.JWT_SUPPORT_SECRET]).size !== 3) {
    problems.push('the three JWT secrets must be different');
  }
  if (env.DATA_ENCRYPTION_KEY === DEV_ENCRYPTION_KEY) problems.push('DATA_ENCRYPTION_KEY uses the development key');
  if (env.DEV_FIXED_OTP) problems.push('DEV_FIXED_OTP must be empty');
  if (!env.REDIS_URL) problems.push('REDIS_URL is required');
  if (!env.COOKIE_SECURE) problems.push('COOKIE_SECURE must be true');
  if (!env.TURNSTILE_SECRET_KEY || env.TURNSTILE_SECRET_KEY === TURNSTILE_TEST_SECRET) {
    problems.push('TURNSTILE_SECRET_KEY must be a real key');
  }
  if (problems.length) {
    throw new Error(`Unsafe production configuration:\n - ${problems.join('\n - ')}`);
  }
}

function toConfig(env: Env): Config {
  return {
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    isTest: env.NODE_ENV === 'test',
    appName: env.APP_NAME,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    trustProxy: env.TRUST_PROXY,
    workersInProcess: env.WORKERS_IN_PROCESS,
    urls: { web: env.PUBLIC_WEB_URL, admin: env.PUBLIC_ADMIN_URL, api: env.PUBLIC_API_URL },
    corsOrigins: env.CORS_ORIGINS,
    mongoUri: env.MONGODB_URI,
    redisUrl: env.REDIS_URL,
    jwt: {
      memberSecret: env.JWT_MEMBER_SECRET,
      staffSecret: env.JWT_STAFF_SECRET,
      supportSecret: env.JWT_SUPPORT_SECRET,
      accessTtlMin: env.ACCESS_TOKEN_TTL_MIN,
    },
    memberRefreshTtlDays: env.MEMBER_REFRESH_TTL_DAYS,
    staffRefreshTtlHours: env.STAFF_REFRESH_TTL_HOURS,
    cookieSecure: env.COOKIE_SECURE,
    otp: { provider: env.OTP_PROVIDER, devFixedCode: env.DEV_FIXED_OTP },
    encryption: { key: Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64'), keyId: env.DATA_ENCRYPTION_KEY_ID },
    turnstileSecret: env.TURNSTILE_SECRET_KEY,
    s3: {
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKey: env.S3_ACCESS_KEY,
      secretKey: env.S3_SECRET_KEY,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    },
    smtpUrl: env.SMTP_URL,
    emailFrom: env.EMAIL_FROM,
  };
}

let current: Config | undefined;

/**
 * Builds the config from process.env (plus the root .env file outside tests).
 * Tests pass `overrides` to set values without touching process.env.
 */
export function initConfig(overrides: Record<string, string> = {}): Config {
  const underTest = process.env.NODE_ENV === 'test' || process.env.VITEST !== undefined;
  if (!underTest) loadRootEnvFile();
  const parsed = envSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment variables:\n - ${lines.join('\n - ')}`);
  }
  if (parsed.data.NODE_ENV === 'production') assertProductionSafe(parsed.data);
  current = toConfig(parsed.data);
  return current;
}

/** The config built by initConfig(). Builds it on first use. */
export function getConfig(): Config {
  return current ?? initConfig();
}
