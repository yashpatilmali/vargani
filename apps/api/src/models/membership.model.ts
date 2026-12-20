// A user's role in one mandal. One person can belong to several mandals.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { MANDAL_ROLES, MEMBERSHIP_STATUSES } from '@vargani/shared';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const membershipSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    role: { type: String, enum: [...MANDAL_ROLES], required: true },
    status: { type: String, enum: [...MEMBERSHIP_STATUSES], default: 'INVITED' },
    displayName: { type: String, trim: true, default: '', maxlength: 80 },
    invitedBy: { type: ObjectId },
    invitedAt: { type: Date, default: () => new Date() },
    joinedAt: { type: Date },
    removedAt: { type: Date },
    removedBy: { type: ObjectId },
    notificationPrefs: {
      mode: { type: String, enum: ['ALL', 'ABOVE', 'DAILY', 'OFF'], default: 'ALL' },
      thresholdPaise: { type: Number, default: 0, min: 0 },
    },
  },
  schemaOptions('memberships'),
);

membershipSchema.plugin(tenantScoped);
membershipSchema.index({ mandalId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ mandalId: 1, role: 1, status: 1 });
// Global on purpose: lists "my mandals" at login, before any mandal is chosen.
membershipSchema.index({ userId: 1, status: 1 });

export type Membership = InferSchemaType<typeof membershipSchema>;
export type MembershipDoc = HydratedDocument<Membership>;
export const MembershipModel = model('Membership', membershipSchema);
