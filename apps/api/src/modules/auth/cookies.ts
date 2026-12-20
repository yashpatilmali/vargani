// Refresh-token cookies: httpOnly (JavaScript cannot read them), Secure in production,
// host-only on the API domain, and limited to the refresh/logout paths.
// The Android app (Phase 6) has no cookies: it sends "X-Client: mobile" and gets the refresh
// token in the response body instead, then sends it back in the "X-Refresh-Token" header.
import type { Request, Response } from 'express';
import { getConfig } from '../../config/env';

type Kind = 'member' | 'staff';

const COOKIE = {
  member: { name: 'vg_rt', path: '/api/v1/auth', sameSite: 'lax' },
  staff: { name: 'vg_art', path: '/api/v1/admin/auth', sameSite: 'strict' },
} as const;

export function isMobileClient(req: Request): boolean {
  return req.get('x-client') === 'mobile';
}

export function setRefreshCookie(res: Response, kind: Kind, rawToken: string, maxAgeMs: number): void {
  const cookie = COOKIE[kind];
  res.cookie(cookie.name, rawToken, {
    httpOnly: true,
    secure: getConfig().cookieSecure,
    sameSite: cookie.sameSite,
    path: cookie.path,
    maxAge: maxAgeMs,
  });
}

export function clearRefreshCookie(res: Response, kind: Kind): void {
  const cookie = COOKIE[kind];
  res.clearCookie(cookie.name, { path: cookie.path, httpOnly: true, secure: getConfig().cookieSecure, sameSite: cookie.sameSite });
}

export function readRefreshToken(req: Request, kind: Kind): string | undefined {
  const fromCookie = (req.cookies as Record<string, string> | undefined)?.[COOKIE[kind].name];
  return fromCookie || req.get('x-refresh-token') || undefined;
}
