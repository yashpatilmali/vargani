// Running totals for one campaign, so dashboards never re-add every donation.
// Changed only with $inc inside the confirm, void, refund and handover transactions
// (apps/api/src/modules/donations/ledger.service.ts).
//
// The by* fields are maps keyed by enum value, user id, area id or IST day ("2027-09-07"),
// each holding { paise, count } (collectors also hold cashPendingPaise).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const totalsSchema = new Schema(
  {
    netPaise: { type: Number, default: 0 }, // received, minus voided and refunded
    count: { type: Number, default: 0 }, // successful receipts still counted
    grossPaise: { type: Number, default: 0 },
    voidedPaise: { type: Number, default: 0 },
    voidedCount: { type: Number, default: 0 },
    refundedPaise: { type: Number, default: 0 },
    refundedCount: { type: Number, default: 0 },
  },
  { _id: false },
);

const campaignStatsSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    campaignId: { type: ObjectId, ref: 'Campaign', required: true },
    totals: { type: totalsSchema, required: true, default: () => ({}) },
    cashPendingPaise: { type: Number, default: 0 },
    byMethod: { type: Schema.Types.Mixed, default: () => ({}) },
    bySource: { type: Schema.Types.Mixed, default: () => ({}) },
    byCollector: { type: Schema.Types.Mixed, default: () => ({}) },
    byArea: { type: Schema.Types.Mixed, default: () => ({}) },
    byDay: { type: Schema.Types.Mixed, default: () => ({}) },
    lastDonationAt: { type: Date },
    version: { type: Number, default: 0 }, // +1 on every change; lets clients spot missed events
  },
  { ...schemaOptions('campaign_stats'), minimize: false },
);

campaignStatsSchema.plugin(tenantScoped);
campaignStatsSchema.index({ mandalId: 1, campaignId: 1 }, { unique: true });

export type CampaignStats = InferSchemaType<typeof campaignStatsSchema>;
export type CampaignStatsDoc = HydratedDocument<CampaignStats>;
export const CampaignStatsModel = model('CampaignStats', campaignStatsSchema);
