// /api/v1/mandals/:mandalId: mandal routes for members. Phase 1 has only the mandal home;
// members, campaigns, donations and the rest arrive in later phases on this router.
import { Router } from 'express';
import type { MandalHomeResponse } from '@vargani/shared';
import { route } from '../../http/route';
import { requireMember } from '../../middleware/auth';
import { requireMembership } from '../../middleware/membership';

export const mandalsRouter = Router();

mandalsRouter.get(
  '/:mandalId',
  requireMember,
  requireMembership(),
  route({}, async ({ req }): Promise<MandalHomeResponse> => {
    const { mandal, role, readOnly } = req.tenant!;
    return {
      mandal: {
        id: mandal.id,
        slug: mandal.slug,
        name: { deva: mandal.name.deva, en: mandal.name.en },
        type: mandal.type,
        status: mandal.status,
        defaultLang: mandal.settings.defaultLang,
      },
      role,
      readOnly,
    };
  }),
);
