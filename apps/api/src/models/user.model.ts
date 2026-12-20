// A person who can log in to the mandal app with mobile + OTP.
// One user can belong to several mandals through memberships.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { langField, schemaOptions } from './_common';

const userSchema = new Schema(
  {
    mobile: { type: String, required: true, trim: true }, // E.164, "+91XXXXXXXXXX"
    name: { type: String, trim: true, default: '', maxlength: 80 },
    preferredLang: langField,
    status: { type: String, enum: ['ACTIVE', 'BLOCKED'], default: 'ACTIVE' },
    lastLoginAt: { type: Date },
  },
  schemaOptions('users'),
);

userSchema.index({ mobile: 1 }, { unique: true });

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;
export const UserModel = model('User', userSchema);
