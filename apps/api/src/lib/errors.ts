// Errors that map to an HTTP response. `code` is stable and translated by the frontends
// (packages/shared/src/i18n/*/errors.json), so never put user-facing text in it.

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message?: string,
    public readonly details?: unknown,
  ) {
    super(message ?? code);
    this.name = 'AppError';
  }
}

export const badRequest = (code = 'VALIDATION_ERROR', details?: unknown) => new AppError(400, code, code, details);
export const unauthorized = (code = 'UNAUTHORIZED') => new AppError(401, code);
export const forbidden = (code = 'FORBIDDEN') => new AppError(403, code);
export const notFound = (code = 'NOT_FOUND') => new AppError(404, code);
export const conflict = (code: string, details?: unknown) => new AppError(409, code, code, details);
export const tooManyRequests = (code = 'RATE_LIMITED', retryAfterSec?: number) =>
  new AppError(429, code, code, retryAfterSec ? { retryAfterSec } : undefined);

/** Thrown by the tenant plugin when a query on tenant data has no mandalId. Always a bug. */
export class TenantScopeError extends Error {
  constructor(model: string, operation: string) {
    super(`Tenant-scoped query without mandalId: ${model}.${operation}`);
    this.name = 'TenantScopeError';
  }
}
