// A small wrapper for route handlers: validates params, query and body with zod schemas from
// @vargani/shared, calls the handler with typed input, and sends its return value as JSON.
//
//   router.post('/otp/verify', route({ body: otpVerifySchema }, async ({ body }) => verify(body)));
import type { Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';

interface Schemas<B, Q, P> {
  body?: z.ZodType<B>;
  query?: z.ZodType<Q>;
  params?: z.ZodType<P>;
}

interface HandlerInput<B, Q, P> {
  body: B;
  query: Q;
  params: P;
  req: Request;
  res: Response;
}

export function route<B = undefined, Q = undefined, P = undefined>(
  schemas: Schemas<B, Q, P>,
  handler: (input: HandlerInput<B, Q, P>) => Promise<unknown>,
): RequestHandler {
  return async (req, res) => {
    const input = {
      body: schemas.body ? schemas.body.parse(req.body ?? {}) : undefined,
      query: schemas.query ? schemas.query.parse(req.query) : undefined,
      params: schemas.params ? schemas.params.parse(req.params) : undefined,
      req,
      res,
    } as HandlerInput<B, Q, P>;
    const result = await handler(input);
    if (!res.headersSent) res.json(result ?? { ok: true });
  };
}
