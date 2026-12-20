// Tenant isolation, layer 1: every /mandals/:mandalId route checks that the logged-in member
// belongs to that mandal before anything else runs. Non-members get 403 whether or not the
// mandal exists, so ids cannot be probed.
import type { RequestHandler } from 'express';
import { Types } from 'mongoose';
import { can, isMandalWritable, objectIdSchema, type Permission } from '@vargani/shared';
import { AppError, forbidden, unauthorized } from '../lib/errors';
import { mandalsRepo } from '../repositories/mandals.repo';
import { membershipsRepo } from '../repositories/memberships.repo';

export function requireMembership(options: { permission?: Permission; write?: boolean } = {}): RequestHandler {
  return async (req, _res, next) => {
    if (!req.member) throw unauthorized();
    const parsed = objectIdSchema.safeParse(req.params.mandalId);
    if (!parsed.success) throw forbidden();

    const mandalId = new Types.ObjectId(parsed.data);
    const membership = await membershipsRepo.findActive(mandalId, req.member.userId);
    if (!membership) throw forbidden();
    const mandal = await mandalsRepo.findById(mandalId);
    if (!mandal) throw forbidden();

    if (options.permission && !can(membership.role, options.permission)) throw forbidden();
    const readOnly = !isMandalWritable(mandal.status, mandal.plan?.validTill);
    if (options.write && readOnly) throw new AppError(423, 'MANDAL_READ_ONLY');

    req.tenant = {
      mandalId,
      mandal,
      role: membership.role,
      readOnly,
      actor: { type: 'MEMBER', id: membership.userId, role: membership.role, name: membership.displayName },
    };
    next();
  };
}
