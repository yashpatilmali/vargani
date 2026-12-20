// /api/health (is the process up?) and /api/ready (can it reach MongoDB and Redis?).
import { Router } from 'express';
import mongoose from 'mongoose';
import { getDeps } from '../../deps';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

healthRouter.get('/ready', async (_req, res) => {
  const mongo = mongoose.connection.readyState === 1;
  const { redis } = getDeps();
  let redisOk: boolean | 'not-configured' = 'not-configured';
  if (redis) redisOk = await redis.ping().then((r) => r === 'PONG').catch(() => false);
  const ok = mongo && redisOk !== false;
  res.status(ok ? 200 : 503).json({ ok, mongo, redis: redisOk });
});
