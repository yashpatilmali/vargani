// Platform staff: Super Admin and Support. They use the admin portal only,
// with email + password + TOTP.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { STAFF_ROLES } from '@vargani/shared';
import { langField, schemaOptions } from './_common';

const totpSchema = new Schema(
  {
    secretEnc: { type: String, default: '' }, // encrypted with lib/crypto encryptSecret()
    pendingSecretEnc: { type: String, default: '' }, // during enrollment, before the first code
    enabledAt: { type: Date },
    lastUsedStep: { type: Number, default: null }, // blocks replay of a used code
  },
  { _id: false },
);

const staffUserSchema = new Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    role: { type: String, enum: [...STAFF_ROLES], required: true },
    passwordHash: { type: String, default: '' }, // argon2id; empty until the invite is accepted
    totp: { type: totpSchema, required: true, default: () => ({}) },
    backupCodeHashes: { type: [String], default: [] },
    status: { type: String, enum: ['INVITED', 'ACTIVE', 'DISABLED'], default: 'ACTIVE' },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    preferredLang: langField,
    lastLoginAt: { type: Date },
  },
  schemaOptions('staff_users'),
);

staffUserSchema.index({ email: 1 }, { unique: true });

export type StaffUser = InferSchemaType<typeof staffUserSchema>;
export type StaffUserDoc = HydratedDocument<StaffUser>;
export const StaffUserModel = model('StaffUser', staffUserSchema);
