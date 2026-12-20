// Who is acting, and inside which mandal. Every function that touches tenant data takes a
// TenantContext, and every query it runs includes ctx.mandalId (tenant isolation, layer 2).
import type { Types } from 'mongoose';
import type { MandalRole } from '@vargani/shared';

export interface Actor {
  type: 'MEMBER' | 'STAFF' | 'SYSTEM' | 'DONOR';
  id?: Types.ObjectId;
  name?: string;
  role?: string;
}

export interface TenantContext {
  mandalId: Types.ObjectId;
  actor: Actor;
  /** The member's role in this mandal, when the actor is a member. */
  role?: MandalRole;
}

/** A context for background jobs and scripts acting on one mandal. */
export function systemContext(mandalId: Types.ObjectId, name = 'system'): TenantContext {
  return { mandalId, actor: { type: 'SYSTEM', name } };
}
