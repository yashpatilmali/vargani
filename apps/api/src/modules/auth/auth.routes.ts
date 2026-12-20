// /api/v1/auth: member login with mobile + OTP, refresh and logout.
import { Router, type Request } from 'express';
import { langSchema, otpRequestSchema, otpVerifySchema } from '@vargani/shared';
import { route } from '../../http/route';
import { unauthorized } from '../../lib/errors';
import { refreshMemberSession, requestLoginOtp, verifyLoginOtp, type MemberSession } from './auth.service';
import { clearRefreshCookie, isMobileClient, readRefreshToken, setRefreshCookie } from './cookies';
import { revokeSession, type SessionMeta } from './sessions.service';

export const authRouter = Router();

function sessionMeta(req: Request): SessionMeta {
  return { client: isMobileClient(req) ? 'MOBILE' : 'WEB', ip: req.ip, userAgent: req.get('user-agent') };
}

/** Web gets the refresh token as an httpOnly cookie; the Android app gets it in the body. */
function respondWithSession(req: Request, res: Parameters<typeof setRefreshCookie>[0], session: MemberSession) {
  const { refreshToken, refreshTtlMs, ...body } = session;
  if (isMobileClient(req)) return { ...body, refreshToken };
  setRefreshCookie(res, 'member', refreshToken, refreshTtlMs);
  return body;
}

authRouter.post(
  '/otp/request',
  route({ body: otpRequestSchema }, async ({ body, req }) => {
    const lang = langSchema.catch('mr').parse(req.get('x-lang'));
    return requestLoginOtp({ mobile: body.mobile, turnstileToken: body.turnstileToken, ip: req.ip, lang });
  }),
);

authRouter.post(
  '/otp/verify',
  route({ body: otpVerifySchema }, async ({ body, req, res }) => {
    const session = await verifyLoginOtp({ mobile: body.mobile, code: body.code, meta: sessionMeta(req) });
    return respondWithSession(req, res, session);
  }),
);

authRouter.post(
  '/refresh',
  route({}, async ({ req, res }) => {
    const token = readRefreshToken(req, 'member');
    if (!token) throw unauthorized('SESSION_EXPIRED');
    const session = await refreshMemberSession(token, sessionMeta(req));
    return respondWithSession(req, res, session);
  }),
);

authRouter.post(
  '/logout',
  route({}, async ({ req, res }) => {
    const token = readRefreshToken(req, 'member');
    if (token) await revokeSession(token);
    clearRefreshCookie(res, 'member');
    return { ok: true };
  }),
);
