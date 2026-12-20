// DPDP Act erasure requests: personal data is anonymised, amounts and receipts are kept.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const privacyRequestSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    donorId: { type: ObjectId, ref: 'Donor' },
    mobileHash: { type: String, required: true }, // never the number itself
    type: { type: String, enum: ['ERASURE'], default: 'ERASURE' },
    status: { type: String, enum: ['DONE', 'FAILED'], required: true },
    verifiedVia: { type: String, enum: ['OTP'], default: 'OTP' },
    requestedAt: { type: Date, default: () => new Date() },
    completedAt: { type: Date },
    affected: {
      donations: { type: Number, default: 0 },
      notificationLogs: { type: Number, default: 0 },
      webhookEvents: { type: Number, default: 0 },
    },
  },
  schemaOptions('privacy_requests'),
);

privacyRequestSchema.plugin(tenantScoped);
privacyRequestSchema.index({ mandalId: 1, requestedAt: -1 });

export type PrivacyRequest = InferSchemaType<typeof privacyRequestSchema>;
export type PrivacyRequestDoc = HydratedDocument<PrivacyRequest>;
export const PrivacyRequestModel = model('PrivacyRequest', privacyRequestSchema);
