// /api/v1/public: donor-facing endpoints, no login. Phase 1 only returns the basic mandal
// details for the donor page placeholder; donations arrive in Phase 3.
import { Router } from 'express';
import { slugParamsSchema, type PublicMandalResponse } from '@vargani/shared';
import { getDeps } from '../../deps';
import { route } from '../../http/route';
import { rateLimit } from '../../infra/rate-limit';
import { notFound } from '../../lib/errors';
import { mandalsRepo } from '../../repositories/mandals.repo';

export const publicRouter = Router();
publicRouter.use(rateLimit(() => getDeps().limiters.publicPerIp));

/** Mandals that were never approved are not public. */
const PUBLIC_STATUSES = new Set(['ACTIVE', 'SUSPENDED', 'EXPIRED']);

publicRouter.get(
  '/mandals/:slug',
  route({ params: slugParamsSchema }, async ({ params, res }): Promise<PublicMandalResponse> => {
    const mandal = await mandalsRepo.findBySlug(params.slug);
    if (!mandal || !PUBLIC_STATUSES.has(mandal.status)) throw notFound();
    res.set('Cache-Control', 'public, max-age=15');
    return {
      slug: mandal.slug,
      name: { deva: mandal.name.deva, en: mandal.name.en },
      type: mandal.type,
      defaultLang: mandal.settings.defaultLang,
      collecting: false,
    };
  }),
);
