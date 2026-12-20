// Checks the "Authorization: Bearer <access token>" header.
import type { RequestHandler } from 'express';
import type { StaffRole } from '@vargani/shared';
import { forbidden, unauthorized } from '../lib/errors';
import { verifyAccessToken } from '../modules/auth/tokens';

function bearerToken(header: string | undefined): string | undefined {
  return header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
}

/** Mandal members (mobile + OTP login). */
export const requireMember: RequestHandler = async (req, _res, next) => {
  const token = bearerToken(req.get('authorization'));
  if (!token) throw unauthorized();
  try {
    const claims = await verifyAccessToken('member', token);
    req.member = { userId: claims.sub, sessionId: claims.sid };
  } catch {
    throw unauthorized();
  }
  next();
};

/** Platform staff (email + password + TOTP). Optionally limited to some roles. */
export function requireStaff(roles?: StaffRole[]): RequestHandler {
  return async (req, _res, next) => {
    const token = bearerToken(req.get('authorization'));
    if (!token) throw unauthorized();
    let role: StaffRole;
    try {
      const claims = await verifyAccessToken('staff', token);
      role = claims.role as StaffRole;
      req.staff = { staffId: claims.sub, role, sessionId: claims.sid };
    } catch {
      throw unauthorized();
    }
    if (roles && !roles.includes(role)) throw forbidden();
    next();
  };
}
