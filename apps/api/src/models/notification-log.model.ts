// One row per attempt to send a message (WhatsApp, SMS, email, push).
// The full recipient is never stored here: only a masked form and a hash for lookups.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { LANGS } from '@vargani/shared';
import { ObjectId, schemaOptions } from './_common';

const notificationLogSchema = new Schema(
  {
    mandalId: { type: ObjectId, default: null },
    donationId: { type: ObjectId },
    recipientType: { type: String, enum: ['DONOR', 'MEMBER', 'OWNER', 'STAFF'], required: true },
    channel: { type: String, enum: ['WHATSAPP', 'SMS', 'EMAIL', 'PUSH'], required: true },
    provider: { type: String, required: true },
    toMasked: { type: String, default: '' },
    toHash: { type: String, default: '' },
    templateKey: { type: String, default: '' },
    lang: { type: String, enum: [...LANGS] },
    attempt: { type: Number, default: 1 },
    status: { type: String, enum: ['QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED'], default: 'QUEUED' },
    providerMessageId: { type: String },
    error: { code: { type: String }, message: { type: String } },
  },
  schemaOptions('notification_logs'),
);

notificationLogSchema.index({ mandalId: 1, createdAt: -1 });
notificationLogSchema.index({ mandalId: 1, donationId: 1 });
notificationLogSchema.index(
  { provider: 1, providerMessageId: 1 },
  { unique: true, partialFilterExpression: { providerMessageId: { $type: 'string' } } },
);

export type NotificationLog = InferSchemaType<typeof notificationLogSchema>;
export type NotificationLogDoc = HydratedDocument<NotificationLog>;
export const NotificationLogModel = model('NotificationLog', notificationLogSchema);
