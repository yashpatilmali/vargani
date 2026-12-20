// Gap-free sequences per mandal and campaign. The receipt counter is incremented with $inc
// inside the same transaction that confirms the donation, so an aborted transaction never
// uses up a number.
import { model, Schema, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const counterSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    campaignId: { type: ObjectId, ref: 'Campaign', required: true },
    name: { type: String, enum: ['RECEIPT', 'EXPENSE_VOUCHER'], required: true },
    seq: { type: Number, default: 0 },
  },
  schemaOptions('counters'),
);

counterSchema.plugin(tenantScoped);
counterSchema.index({ mandalId: 1, campaignId: 1, name: 1 }, { unique: true });

export type Counter = InferSchemaType<typeof counterSchema>;
export const CounterModel = model('Counter', counterSchema);
