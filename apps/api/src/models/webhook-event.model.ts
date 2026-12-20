// Every raw payment-gateway webhook, stored before processing.
// Stores mandalId but is NOT tenant-scoped: deduplication happens before the mandal is known.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { ObjectId, schemaOptions } from './_common';

const webhookEventSchema = new Schema(
  {
    provider: { type: String, required: true }, // "razorpay"
    eventId: { type: String, required: true }, // x-razorpay-event-id header
    source: { type: String, enum: ['MANDAL', 'PLATFORM'], required: true },
    mandalId: { type: ObjectId },
    accountId: { type: String, default: '' }, // payload account_id
    event: { type: String, required: true }, // payment.captured, qr_code.credited, ...
    rawBody: { type: String, required: true }, // exact bytes received, for audits and replays
    receivedAt: { type: Date, default: () => new Date() },
    status: {
      type: String,
      enum: ['RECEIVED', 'PROCESSED', 'IGNORED', 'UNMATCHED', 'FAILED'],
      default: 'RECEIVED',
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: '' },
    processedAt: { type: Date },
    related: { donationId: { type: ObjectId }, paymentId: { type: String } },
  },
  schemaOptions('webhook_events'),
);

webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });
webhookEventSchema.index({ mandalId: 1, receivedAt: -1 });
webhookEventSchema.index({ status: 1, receivedAt: 1 });
webhookEventSchema.index({ receivedAt: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 }); // about 13 months

export type WebhookEvent = InferSchemaType<typeof webhookEventSchema>;
export type WebhookEventDoc = HydratedDocument<WebhookEvent>;
export const WebhookEventModel = model('WebhookEvent', webhookEventSchema);
