// Turns every error into the standard body: { error: { code, details? } }.
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors';
import { getLogger } from '../lib/logger';

/** Our zod messages are error codes like "INVALID_MOBILE"; anything else becomes VALIDATION_ERROR. */
const isErrorCode = (message: string | undefined) => !!message && /^[A-Z][A-Z0-9_]+$/.test(message);

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND' } });
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  if (error instanceof ZodError) {
    const first = error.issues[0];
    res.status(400).json({
      error: {
        code: isErrorCode(first?.message) ? first!.message : 'VALIDATION_ERROR',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          code: isErrorCode(issue.message) ? issue.message : 'INVALID_VALUE',
        })),
      },
    });
    return;
  }

  if (error instanceof AppError) {
    const retryAfter = (error.details as { retryAfterSec?: number } | undefined)?.retryAfterSec;
    if (retryAfter) res.set('Retry-After', String(retryAfter));
    res.status(error.status).json({ error: { code: error.code, details: error.details } });
    return;
  }

  // Errors from express.json(): malformed JSON or a body that is too large.
  const type = (error as { type?: string }).type;
  if (type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON' } });
    return;
  }
  if (type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE' } });
    return;
  }

  (req.log ?? getLogger()).error({ err: error }, 'unhandled error');
  res.status(500).json({ error: { code: 'INTERNAL' } });
};
