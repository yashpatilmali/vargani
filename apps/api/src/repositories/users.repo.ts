// Users are platform-level (one person, many mandals), so these queries need no mandalId.
import type { Types } from 'mongoose';
import type { Lang } from '@vargani/shared';
import { UserModel, type UserDoc } from '../models';

export const usersRepo = {
  findById(id: Types.ObjectId | string): Promise<UserDoc | null> {
    return UserModel.findById(id).exec();
  },

  findByMobile(mobile: string): Promise<UserDoc | null> {
    return UserModel.findOne({ mobile }).exec();
  },

  /** Creates the user on first login and records the login time. */
  async upsertOnLogin(mobile: string): Promise<UserDoc> {
    const user = await UserModel.findOneAndUpdate(
      { mobile },
      { $setOnInsert: { mobile }, $set: { lastLoginAt: new Date() } },
      { upsert: true, returnDocument: 'after' },
    ).exec();
    return user!;
  },

  updateProfile(id: Types.ObjectId | string, patch: { name?: string; preferredLang?: Lang }): Promise<UserDoc | null> {
    return UserModel.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after', runValidators: true }).exec();
  },
};
