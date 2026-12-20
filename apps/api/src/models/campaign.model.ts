// One collection drive per festival per year, for example "Ganeshotsav 2027".
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { CAMPAIGN_STATUSES, FESTIVALS } from '@vargani/shared';
import { tenantScoped } from '../db/tenant-plugin';
import { bilingualNameSchema, ObjectId, schemaOptions } from './_common';

const campaignSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    festival: { type: String, enum: [...FESTIVALS], required: true },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    name: { type: bilingualNameSchema, required: true },
    startDate: { type: Date },
    endDate: { type: Date },
    targetPaise: { type: Number, min: 0 },
    status: { type: String, enum: [...CAMPAIGN_STATUSES], default: 'DRAFT' },
    // Receipt numbers look like "<receiptPrefix>-000123". Locked once the first receipt exists.
    receiptPrefix: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9-]{3,20}$/ },
    receiptPrefixLocked: { type: Boolean, default: false },
    closedAt: { type: Date },
    closedBy: { type: ObjectId },
  },
  schemaOptions('campaigns'),
);

campaignSchema.plugin(tenantScoped);
campaignSchema.index({ mandalId: 1, festival: 1, year: 1 }, { unique: true });
campaignSchema.index({ mandalId: 1, receiptPrefix: 1 }, { unique: true });
campaignSchema.index({ mandalId: 1, status: 1, startDate: -1 });

export type Campaign = InferSchemaType<typeof campaignSchema>;
export type CampaignDoc = HydratedDocument<Campaign>;
export const CampaignModel = model('Campaign', campaignSchema);
