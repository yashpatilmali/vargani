// "View as mandal" sessions started by platform staff. The mandal Owner can see every one.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { ObjectId, schemaOptions } from './_common';

const supportSessionSchema = new Schema(
  {
    staffId: { type: ObjectId, ref: 'StaffUser', required: true },
    staffName: { type: String, required: true },
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    reason: { type: String, required: true, minlength: 5, maxlength: 500 },
    startedAt: { type: Date, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    endedAt: { type: Date },
    ip: { type: String, default: '' },
  },
  schemaOptions('support_sessions'),
);

supportSessionSchema.index({ mandalId: 1, startedAt: -1 });
supportSessionSchema.index({ staffId: 1, startedAt: -1 });

export type SupportSession = InferSchemaType<typeof supportSessionSchema>;
export type SupportSessionDoc = HydratedDocument<SupportSession>;
export const SupportSessionModel = model('SupportSession', supportSessionSchema);
