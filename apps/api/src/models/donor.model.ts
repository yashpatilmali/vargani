// A mandal's own donor directory. Donors are never shared across mandals:
// the same mobile number in two mandals is two unrelated documents.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { LANGS } from '@vargani/shared';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const donorSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    mobile: { type: String, trim: true }, // E.164; removed on anonymisation
    name: { type: String, trim: true, default: '', maxlength: 120 },
    nameSearch: { type: String, default: '' }, // lowercase copy for prefix search
    areaId: { type: ObjectId },
    address: { type: String, default: '', maxlength: 300 },
    email: { type: String, trim: true, lowercase: true },
    preferredLang: { type: String, enum: [...LANGS], default: 'mr' },
    consent: {
      noticeVersion: { type: String, default: '' },
      givenAt: { type: Date },
      source: { type: String, enum: ['DONATION_PAGE', 'COLLECTOR', 'MANUAL', ''], default: '' },
    },
    showOnWall: { type: Boolean, default: false },
    firstDonationAt: { type: Date },
    lastDonationAt: { type: Date },
    anonymisedAt: { type: Date },
  },
  schemaOptions('donors'),
);

donorSchema.plugin(tenantScoped);
donorSchema.index({ mandalId: 1, mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } });
donorSchema.index({ mandalId: 1, nameSearch: 1 });
donorSchema.index({ mandalId: 1, lastDonationAt: -1 });

export type Donor = InferSchemaType<typeof donorSchema>;
export type DonorDoc = HydratedDocument<Donor>;
export const DonorModel = model('Donor', donorSchema);
