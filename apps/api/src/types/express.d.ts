// Fields our middleware adds to Express requests.
import type { MandalRole, StaffRole } from '@vargani/shared';
import type { MandalDoc } from '../models';
import type { TenantContext } from '../repositories/tenant-context';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireMember. */
      member?: { userId: string; sessionId?: string };
      /** Set by requireStaff. */
      staff?: { staffId: string; role: StaffRole; sessionId?: string };
      /** Set by requireMembership: the mandal, the member's role and whether writes are blocked. */
      tenant?: TenantContext & { mandal: MandalDoc; role: MandalRole; readOnly: boolean };
    }
  }
}

export {};
