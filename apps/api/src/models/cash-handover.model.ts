// A Treasurer confirming that a collector handed over cash (and cheques) for some entries.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const cashHandoverSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    campaignId: { type: ObjectId, ref: 'Campaign', required: true },
    collectorId: { type: ObjectId, ref: 'User', required: true },
    amountPaise: { type: Number, required: true, min: 0 },
    count: { type: Number, required: true, min: 1 },
    donationIds: { type: [ObjectId], required: true },
    receivedBy: { type: ObjectId, ref: 'User', required: true },
    receivedAt: { type: Date, default: () => new Date() },
    note: { type: String, default: '', maxlength: 500 },
  },
  schemaOptions('cash_handovers'),
);

cashHandoverSchema.plugin(tenantScoped);
cashHandoverSchema.index({ mandalId: 1, campaignId: 1, collectorId: 1, receivedAt: -1 });

export type CashHandover = InferSchemaType<typeof cashHandoverSchema>;
export type CashHandoverDoc = HydratedDocument<CashHandover>;
export const CashHandoverModel = model('CashHandover', cashHandoverSchema);
