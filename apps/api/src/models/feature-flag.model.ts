// Platform feature flags, with optional per-mandal overrides.
// Example: "payments.splitSettlement" stays OFF until Mode B is cleared with Razorpay and the CA.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { ObjectId, schemaOptions } from './_common';

const featureFlagSchema = new Schema(
  {
    key: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    enabled: { type: Boolean, default: false },
    mandalOverrides: {
      type: [new Schema({ mandalId: { type: ObjectId, required: true }, enabled: Boolean }, { _id: false })],
      default: [],
    },
    updatedBy: { type: ObjectId },
  },
  schemaOptions('feature_flags'),
);

featureFlagSchema.index({ key: 1 }, { unique: true });

export type FeatureFlag = InferSchemaType<typeof featureFlagSchema>;
export type FeatureFlagDoc = HydratedDocument<FeatureFlag>;
export const FeatureFlagModel = model('FeatureFlag', featureFlagSchema);
