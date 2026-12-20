// Short-lived access tokens (JWT, HS256). Members, staff and support-view tokens use different
// secrets and audiences, so one kind can never be used where another is expected.
import { jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { getConfig } from '../../config/env';

export type TokenKind = 'member' | 'staff' | 'support';

const ISSUER = 'vargani';

function secretFor(kind: TokenKind): Uint8Array {
  const { memberSecret, staffSecret, supportSecret } = getConfig().jwt;
  const secret = kind === 'member' ? memberSecret : kind === 'staff' ? staffSecret : supportSecret;
  return new TextEncoder().encode(secret);
}

export interface AccessClaims {
  sub: string;
  /** Session id, so a token can be tied back to its refresh session. */
  sid?: string;
  role?: string;
  mandalId?: string;
}

export async function signAccessToken(kind: TokenKind, claims: AccessClaims, ttlMin?: number): Promise<string> {
  const { sub, ...rest } = claims;
  const minutes = ttlMin ?? getConfig().jwt.accessTtlMin;
  return new SignJWT(rest)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience(kind)
    .setIssuedAt()
    .setExpirationTime(`${minutes}m`)
    .sign(secretFor(kind));
}

export async function verifyAccessToken(kind: TokenKind, token: string): Promise<JWTPayload & AccessClaims> {
  const { payload } = await jwtVerify(token, secretFor(kind), {
    issuer: ISSUER,
    audience: kind,
    algorithms: ['HS256'],
  });
  if (!payload.sub) throw new Error('Token has no subject');
  return payload as JWTPayload & AccessClaims;
}

export function accessTtlSeconds(): number {
  return getConfig().jwt.accessTtlMin * 60;
}
