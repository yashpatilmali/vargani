// Subscription plans sold to mandals (free trial, per festival, yearly).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { schemaOptions, trilingualTextSchema } from './_common';

const planSchema = new Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: trilingualTextSchema, required: true },
    kind: { type: String, enum: ['TRIAL', 'FESTIVAL', 'YEARLY'], required: true },
    pricePaise: { type: Number, required: true, min: 0 }, // before GST
    gstRateBps: { type: Number, default: 1800 }, // 18%
    durationDays: { type: Number, required: true, min: 1 },
    memberLimit: { type: Number, required: true, min: 1 },
    features: {
      counterQr: { type: Boolean, default: true },
      paymentLinks: { type: Boolean, default: true },
      whatsappReceipts: { type: Boolean, default: true },
      transparencyPage: { type: Boolean, default: true },
      exports: { type: Boolean, default: true },
    },
    isActive: { type: Boolean, default: true },
    isPublic: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  schemaOptions('plans'),
);

planSchema.index({ code: 1 }, { unique: true });
planSchema.index({ isActive: 1, sortOrder: 1 });

export type Plan = InferSchemaType<typeof planSchema>;
export type PlanDoc = HydratedDocument<Plan>;
export const PlanModel = model('Plan', planSchema);
