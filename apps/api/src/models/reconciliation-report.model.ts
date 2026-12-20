// Daily comparison of our ledger with the gateway's payments and settlements (Phase 7).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const reconciliationItemSchema = new Schema({
  type: {
    type: String,
    enum: [
      'MISSING_IN_LEDGER',
      'MISSING_AT_GATEWAY',
      'AMOUNT_MISMATCH',
      'STATUS_MISMATCH',
      'NOT_SETTLED',
      'SETTLEMENT_MISMATCH',
    ],
    required: true,
  },
  paymentId: { type: String },
  donationId: { type: ObjectId },
  details: { type: Schema.Types.Mixed },
  resolvedBy: { type: ObjectId },
  resolvedAt: { type: Date },
  note: { type: String, default: '' },
});

const reconciliationReportSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    provider: { type: String, required: true },
    date: { type: String, required: true }, // IST day, "YYYY-MM-DD"
    status: { type: String, enum: ['OK', 'MISMATCH', 'ERROR'], required: true },
    summary: {
      gatewayCount: { type: Number, default: 0 },
      gatewayPaise: { type: Number, default: 0 },
      ledgerCount: { type: Number, default: 0 },
      ledgerPaise: { type: Number, default: 0 },
      refundsPaise: { type: Number, default: 0 },
      feesPaise: { type: Number, default: 0 },
      taxPaise: { type: Number, default: 0 },
      settledPaise: { type: Number, default: 0 },
    },
    items: { type: [reconciliationItemSchema], default: [] },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    error: { type: String, default: '' },
  },
  schemaOptions('reconciliation_reports'),
);

reconciliationReportSchema.plugin(tenantScoped);
reconciliationReportSchema.index({ mandalId: 1, date: -1, provider: 1 }, { unique: true });
// Global on purpose: the admin overview counts mismatches across mandals (no donor data).
reconciliationReportSchema.index({ status: 1, date: -1 });

export type ReconciliationReport = InferSchemaType<typeof reconciliationReportSchema>;
export type ReconciliationReportDoc = HydratedDocument<ReconciliationReport>;
export const ReconciliationReportModel = model('ReconciliationReport', reconciliationReportSchema);
