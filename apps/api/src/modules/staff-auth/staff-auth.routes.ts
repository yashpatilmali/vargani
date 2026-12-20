// /api/v1/admin/auth and /api/v1/admin/me: staff login for the Super Admin portal.
import { Router, type Request, type Response } from 'express';
import { mfaTokenSchema, staffLoginSchema, staffMfaCodeSchema } from '@vargani/shared';
import { route } from '../../http/route';
import { unauthorized } from '../../lib/errors';
import { requireStaff } from '../../middleware/auth';
import { clearRefreshCookie, readRefreshToken, setRefreshCookie } from '../auth/cookies';
import { revokeSession, type SessionMeta } from '../auth/sessions.service';
import {
  completeTotpEnrollment,
  getStaffProfile,
  refreshStaffSession,
  startTotpEnrollment,
  staffPasswordStep,
  verifyStaffMfa,
  type StaffSession,
} from './staff-auth.service';

export const staffAuthRouter = Router();
export const staffMeRouter = Router();

const meta = (req: Request): SessionMeta => ({ client: 'ADMIN', ip: req.ip, userAgent: req.get('user-agent') });

function respond(res: Response, session: StaffSession) {
  const { refreshToken, refreshTtlMs, ...body } = session;
  setRefreshCookie(res, 'staff', refreshToken, refreshTtlMs);
  return body;
}

staffAuthRouter.post(
  '/login',
  route({ body: staffLoginSchema }, async ({ body, req }) => staffPasswordStep(body.email, body.password, req.ip)),
);

staffAuthRouter.post(
  '/2fa/setup',
  route({ body: mfaTokenSchema }, async ({ body }) => startTotpEnrollment(body.mfaToken)),
);

staffAuthRouter.post(
  '/2fa/enable',
  route({ body: staffMfaCodeSchema }, async ({ body, req, res }) =>
    respond(res, await completeTotpEnrollment(body.mfaToken, body.code, meta(req))),
  ),
);

staffAuthRouter.post(
  '/2fa',
  route({ body: staffMfaCodeSchema }, async ({ body, req, res }) =>
    respond(res, await verifyStaffMfa(body.mfaToken, body.code, meta(req))),
  ),
);

staffAuthRouter.post(
  '/refresh',
  route({}, async ({ req, res }) => {
    const token = readRefreshToken(req, 'staff');
    if (!token) throw unauthorized('SESSION_EXPIRED');
    return respond(res, await refreshStaffSession(token, meta(req)));
  }),
);

staffAuthRouter.post(
  '/logout',
  route({}, async ({ req, res }) => {
    const token = readRefreshToken(req, 'staff');
    if (token) await revokeSession(token);
    clearRefreshCookie(res, 'staff');
    return { ok: true };
  }),
);

staffMeRouter.get(
  '/me',
  requireStaff(),
  route({}, async ({ req }) => ({ staff: await getStaffProfile(req.staff!.staffId) })),
);
