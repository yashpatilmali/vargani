import { trusted, Types } from 'mongoose';
import { tenantBypass } from '../db/tenant-plugin';
import { MembershipModel, type MembershipDoc } from '../models';

export const membershipsRepo = {
  /** The member's active membership in one mandal, or null. */
  findActive(mandalId: Types.ObjectId, userId: Types.ObjectId | string): Promise<MembershipDoc | null> {
    return MembershipModel.findOne({ mandalId, userId: new Types.ObjectId(String(userId)), status: 'ACTIVE' }).exec();
  },

  /**
   * Every mandal a user belongs to, for the mandal picker after login.
   * This is one of the few deliberate cross-mandal reads: it only returns the user's own rows.
   */
  listForUser(userId: Types.ObjectId): Promise<MembershipDoc[]> {
    return MembershipModel.find({ userId, status: trusted({ $in: ['INVITED', 'ACTIVE'] }) })
      .comment(tenantBypass('memberships of the logged-in user'))
      .sort({ createdAt: 1 })
      .exec();
  },

  /** On first login, invitations become active memberships. */
  async activateInvites(userId: Types.ObjectId): Promise<void> {
    await MembershipModel.updateMany(
      { userId, status: 'INVITED' },
      { $set: { status: 'ACTIVE', joinedAt: new Date() } },
    )
      .comment(tenantBypass('activate invitations of the logged-in user'))
      .exec();
  },
};
