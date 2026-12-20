// Tenant isolation, layer 3 (docs/PLAN.md section 2.4).
//
// Every schema that stores mandal data uses this plugin. It throws TenantScopeError when a
// query or aggregate on that collection has no mandalId in its filter, so a forgotten filter
// fails loudly in development and tests instead of leaking another mandal's data.
//
// The few platform jobs that must read across mandals (login, webhook routing, sweepers,
// admin counts) opt out explicitly with a comment:
//
//   Donation.find({ ... }).comment(tenantBypass('notification sweeper'))
//
// The comment also shows up in MongoDB logs, which makes these places easy to audit.
import type { Aggregate, MongooseQueryMiddleware, PipelineStage, Query, Schema } from 'mongoose';
import { TenantScopeError } from '../lib/errors';

const BYPASS_PREFIX = 'tenant-bypass:';

/** Marks a query or aggregate as intentionally reading across mandals. */
export function tenantBypass(reason: string): string {
  return `${BYPASS_PREFIX}${reason}`;
}

function isBypassed(comment: unknown): boolean {
  return typeof comment === 'string' && comment.startsWith(BYPASS_PREFIX) && comment.length > BYPASS_PREFIX.length;
}

/** True when the filter pins mandalId, directly or inside a top-level $and. */
function hasMandalId(filter: Record<string, unknown> | undefined): boolean {
  if (!filter) return false;
  const value = filter.mandalId;
  if (value !== undefined && value !== null) return true;
  const and = filter.$and;
  return Array.isArray(and) && and.some((part) => hasMandalId(part as Record<string, unknown>));
}

const QUERY_OPERATIONS: MongooseQueryMiddleware[] = [
  'countDocuments',
  'deleteMany',
  'deleteOne',
  'distinct',
  'find',
  'findOne',
  'findOneAndDelete',
  'findOneAndReplace',
  'findOneAndUpdate',
  'replaceOne',
  'updateMany',
  'updateOne',
];

export function tenantScoped(schema: Schema): void {
  schema.pre(QUERY_OPERATIONS, async function checkTenantFilter(this: Query<unknown, unknown>) {
    if (isBypassed(this.getOptions().comment)) return;
    if (!hasMandalId(this.getFilter() as Record<string, unknown>)) {
      // `op` (find, updateOne, ...) exists at runtime but is not in Mongoose's type definitions.
      const operation = (this as unknown as { op?: string }).op ?? 'query';
      throw new TenantScopeError(this.model.modelName, operation);
    }
  });

  schema.pre('aggregate', async function checkTenantPipeline(this: Aggregate<unknown>) {
    if (isBypassed(this.options?.comment)) return;
    const first = this.pipeline()[0] as PipelineStage | undefined;
    const match = first && '$match' in first ? (first.$match as Record<string, unknown>) : undefined;
    if (!hasMandalId(match)) {
      throw new TenantScopeError(this.model()?.modelName ?? 'unknown', 'aggregate');
    }
  });
}
