// Gap-free counters that belong to the platform, such as GST invoice numbers per financial year.
// _id is the counter name, for example "INVOICE:2026-27".
import { model, Schema, type InferSchemaType } from 'mongoose';

const platformCounterSchema = new Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { collection: 'platform_counters', timestamps: true },
);

export type PlatformCounter = InferSchemaType<typeof platformCounterSchema>;
export const PlatformCounterModel = model('PlatformCounter', platformCounterSchema);
