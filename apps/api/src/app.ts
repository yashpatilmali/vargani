// The Express app. The order of middleware matters:
//   1. logging, security headers, CORS
//   2. webhooks with express.raw(), BEFORE express.json(), so signatures are checked on raw bytes
//   3. JSON body parser, cookies, global rate limit
//   4. routes, then 404 and the error handler
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { Deps } from './deps';
import { errorHandler, notFoundHandler } from './http/error-handler';
import { rateLimit } from './infra/rate-limit';
import { randomToken } from './lib/crypto';
import { getLogger } from './lib/logger';
import { authRouter } from './modules/auth/auth.routes';
import { healthRouter } from './modules/health/health.routes';
import { mandalsRouter } from './modules/mandals/mandals.routes';
import { meRouter } from './modules/me/me.routes';
import { publicRouter } from './modules/public/public.routes';
import { staffAuthRouter, staffMeRouter } from './modules/staff-auth/staff-auth.routes';
import { webhooksRouter } from './modules/webhooks/webhooks.routes';

export function createApp(deps: Deps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', deps.config.trustProxy);

  app.use(
    pinoHttp({
      logger: getLogger(),
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string | undefined) ?? randomToken(9);
        res.setHeader('x-request-id', id);
        return id;
      },
      autoLogging: { ignore: (req) => req.url === '/api/health' },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || deps.config.corsOrigins.includes(origin)),
      credentials: true,
    }),
  );

  // Raw body for signature checks. Must stay above express.json().
  app.use('/api/v1/webhooks', express.raw({ type: 'application/json', limit: '1mb' }), webhooksRouter);

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', rateLimit(() => deps.limiters.global));

  app.use('/api', healthRouter);
  app.use('/api/v1/public', publicRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/me', meRouter);
  app.use('/api/v1/mandals', mandalsRouter);
  app.use('/api/v1/admin/auth', staffAuthRouter);
  app.use('/api/v1/admin', staffMeRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
