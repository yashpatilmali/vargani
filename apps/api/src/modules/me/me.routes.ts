// /api/v1/me: the logged-in member's profile and mandals.
import { Router } from 'express';
import { updateMeSchema } from '@vargani/shared';
import { route } from '../../http/route';
import { unauthorized } from '../../lib/errors';
import { requireMember } from '../../middleware/auth';
import { usersRepo } from '../../repositories/users.repo';
import { buildMe } from '../auth/auth.service';

export const meRouter = Router();
meRouter.use(requireMember);

meRouter.get(
  '/',
  route({}, async ({ req }) => {
    const user = await usersRepo.findById(req.member!.userId);
    if (!user) throw unauthorized();
    return buildMe(user);
  }),
);

meRouter.patch(
  '/',
  route({ body: updateMeSchema }, async ({ body, req }) => {
    const user = await usersRepo.updateProfile(req.member!.userId, body);
    if (!user) throw unauthorized();
    return buildMe(user);
  }),
);
