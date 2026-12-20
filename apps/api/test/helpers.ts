// Shared test setup: a fresh database per test file, the Express app, and small factories.
import { randomBytes } from 'node:crypto';
import type { Express } from 'express';
import mongoose, { type Types } from 'mongoose';
import request from 'supertest';
import type { MandalRole, MandalStatus } from '@vargani/shared';
import { createApp } from '../src/app';
import { initConfig, type Config } from '../src/config/env';
import { connectMongo, syncAllIndexes } from '../src/db/mongoose';
import { closeDeps, initDeps, type Deps } from '../src/deps';
import {
  CampaignModel,
  CampaignStatsModel,
  MandalModel,
  MembershipModel,
  UserModel,
  type CampaignDoc,
  type MandalDoc,
  type UserDoc,
} from '../src/models';
import { ConsoleOtpProvider } from '../src/providers/otp/console-otp.provider';
import { InlineQueueDriver } from '../src/queues/queues';
import { RecordingRealtimeEmitter } from '../src/realtime/emitter';

export interface TestContext {
  app: Express;
  config: Config;
  deps: Deps;
  otp: ConsoleOtpProvider;
  queues: InlineQueueDriver;
  realtime: RecordingRealtimeEmitter;
  close(): Promise<void>;
}

/** Connects to a new database on the shared replica set and builds the app with test doubles. */
export async function setupTestApp(
  envOverrides: Record<string, string> = {},
  depsOverrides: Partial<Deps> = {},
): Promise<TestContext> {
  const baseUri = process.env.TEST_MONGO_URI;
  if (!baseUri) throw new Error('TEST_MONGO_URI is missing; is test/global-setup.ts configured?');
  const config = initConfig({ NODE_ENV: 'test', REDIS_URL: '', LOG_LEVEL: 'silent', ...envOverrides });

  const dbName = `test_${randomBytes(6).toString('hex')}`;
  await connectMongo(baseUri, { dbName });
  await syncAllIndexes();

  const otp = new ConsoleOtpProvider();
  const queues = new InlineQueueDriver(false);
  const realtime = new RecordingRealtimeEmitter();
  const deps = initDeps(config, { redis: null, otpProvider: otp, queues, realtime, ...depsOverrides });
  const app = createApp(deps);

  return {
    app,
    config,
    deps,
    otp,
    queues,
    realtime,
    async close() {
      await closeDeps();
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    },
  };
}

let mobileCounter = 0;
/** A unique, valid Indian mobile number for each call. */
export function nextMobile(): string {
  mobileCounter += 1;
  return `+9197${String(Date.now() % 1_000_000).padStart(6, '0')}${String(mobileCounter % 100).padStart(2, '0')}`;
}

let codeCounter = 0;
export async function createMandal(
  overrides: Partial<{ status: MandalStatus; slug: string; code: string }> = {},
): Promise<MandalDoc> {
  codeCounter += 1;
  const suffix = String.fromCharCode(65 + (codeCounter % 26)) + String.fromCharCode(65 + Math.floor(codeCounter / 26) % 26);
  return MandalModel.create({
    slug: overrides.slug ?? `test-mandal-${codeCounter}-${randomBytes(2).toString('hex')}`,
    code: overrides.code ?? `TM${suffix}`,
    name: { deva: `चाचणी मंडळ ${codeCounter}`, en: `Test Mandal ${codeCounter}` },
    type: 'GANPATI',
    status: overrides.status ?? 'ACTIVE',
    settings: { areas: [{ name: 'शिवाजी नगर' }, { name: 'Ganesh Peth' }] },
  });
}

export async function createUser(name = 'Test User'): Promise<UserDoc> {
  return UserModel.create({ mobile: nextMobile(), name, preferredLang: 'mr' });
}

export async function addMember(mandal: MandalDoc, user: UserDoc, role: MandalRole): Promise<void> {
  await MembershipModel.create({ mandalId: mandal._id, userId: user._id, role, status: 'ACTIVE', displayName: user.name });
}

export async function createCampaign(
  mandal: MandalDoc,
  prefix = `${mandal.code}-2027`,
  year = 2027,
): Promise<CampaignDoc> {
  const campaign = await CampaignModel.create({
    mandalId: mandal._id,
    festival: 'GANESHOTSAV',
    year,
    name: { deva: 'गणेशोत्सव 2027', en: 'Ganeshotsav 2027' },
    status: 'ACTIVE',
    receiptPrefix: prefix,
  });
  await CampaignStatsModel.create({ mandalId: mandal._id, campaignId: campaign._id });
  return campaign;
}

/** Logs a member in through the real OTP endpoints and returns the access token and cookie. */
export async function loginMember(ctx: TestContext, mobile: string): Promise<{ accessToken: string; cookie: string }> {
  await request(ctx.app).post('/api/v1/auth/otp/request').send({ mobile }).expect(200);
  const code = ctx.otp.lastCodeFor(mobile)!;
  const res = await request(ctx.app).post('/api/v1/auth/otp/verify').send({ mobile, code }).expect(200);
  const setCookie = res.headers['set-cookie'] as unknown as string[];
  return { accessToken: res.body.accessToken as string, cookie: setCookie[0]!.split(';')[0]! };
}

export const oid = (doc: { _id: Types.ObjectId }) => doc._id;
