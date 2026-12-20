// Devices that receive push notifications: Web Push (PWA) or Expo (Android app).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { ObjectId, schemaOptions } from './_common';

const pushSubscriptionSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['WEB_PUSH', 'EXPO'], required: true },
    endpoint: { type: String },
    keys: { p256dh: { type: String }, auth: { type: String } },
    expoToken: { type: String },
    userAgent: { type: String, default: '', maxlength: 500 },
    lastSeenAt: { type: Date, default: () => new Date() },
    failures: { type: Number, default: 0 },
  },
  schemaOptions('push_subscriptions'),
);

pushSubscriptionSchema.index(
  { endpoint: 1 },
  { unique: true, partialFilterExpression: { endpoint: { $type: 'string' } } },
);
pushSubscriptionSchema.index(
  { expoToken: 1 },
  { unique: true, partialFilterExpression: { expoToken: { $type: 'string' } } },
);
pushSubscriptionSchema.index({ userId: 1 });

export type PushSubscription = InferSchemaType<typeof pushSubscriptionSchema>;
export type PushSubscriptionDoc = HydratedDocument<PushSubscription>;
export const PushSubscriptionModel = model('PushSubscription', pushSubscriptionSchema);
