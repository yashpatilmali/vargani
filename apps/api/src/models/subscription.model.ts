// A mandal's paid (or trial) plan period. Platform billing money is completely separate from
// donation money: different collections, different gateway account, different webhook endpoint.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions, trilingualTextSchema } from './_common';

const subscriptionSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    planId: { type: ObjectId, ref: 'Plan', required: true },
    planSnapshot: {
      code: { type: String, required: true },
      name: { type: trilingualTextSchema },
      durationDays: { type: Number },
      memberLimit: { type: Number },
      features: { type: Schema.Types.Mixed, default: () => ({}) },
    },
    validFrom: { type: Date, required: true },
    validTill: { type: Date, required: true },
    status: { type: String, enum: ['PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED'], default: 'ACTIVE' },
    source: { type: String, enum: ['TRIAL', 'ONLINE', 'ADMIN_GRANT'], required: true },
    amounts: {
      taxablePaise: { type: Number, default: 0 },
      cgstPaise: { type: Number, default: 0 },
      sgstPaise: { type: Number, default: 0 },
      igstPaise: { type: Number, default: 0 },
      totalPaise: { type: Number, default: 0 },
    },
    platformOrderId: { type: String },
    platformPaymentId: { type: String },
    invoiceId: { type: ObjectId, ref: 'Invoice' },
    createdBy: { type: ObjectId },
  },
  schemaOptions('subscriptions'),
);

subscriptionSchema.plugin(tenantScoped);
subscriptionSchema.index({ mandalId: 1, validTill: -1 });
// Global on purpose: payment idempotency and the plan-expiry job.
subscriptionSchema.index(
  { platformPaymentId: 1 },
  { unique: true, partialFilterExpression: { platformPaymentId: { $type: 'string' } } },
);
subscriptionSchema.index({ status: 1, validTill: 1 });

export type Subscription = InferSchemaType<typeof subscriptionSchema>;
export type SubscriptionDoc = HydratedDocument<Subscription>;
export const SubscriptionModel = model('Subscription', subscriptionSchema);
