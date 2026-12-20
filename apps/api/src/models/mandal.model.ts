// The tenant root. Every tenant document's mandalId is a Mandal _id.
// This collection is not tenant-scoped itself: it is looked up by _id or slug.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { DEFAULT_AMOUNT_CHIPS_PAISE, MANDAL_STATUSES, MANDAL_TYPES } from '@vargani/shared';
import { bilingualNameSchema, langField, ObjectId, schemaOptions, trilingualTextSchema } from './_common';

const personSchema = new Schema(
  { name: { type: String, trim: true, default: '' }, mobile: { type: String, trim: true, default: '' } },
  { _id: false },
);

const documentSchema = new Schema(
  {
    id: { type: String, required: true },
    key: { type: String, required: true }, // object key in the private bucket
    fileName: { type: String, default: '' },
    mime: { type: String, default: '' },
    size: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const reviewEntrySchema = new Schema(
  {
    at: { type: Date, default: () => new Date() },
    by: { type: ObjectId }, // staff user, or the applicant for RESUBMITTED
    action: { type: String, enum: ['SUBMITTED', 'INFO_REQUESTED', 'RESUBMITTED', 'APPROVED', 'REJECTED'], required: true },
    message: { type: String, default: '', maxlength: 2000 },
  },
  { _id: false },
);

const areaSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  active: { type: Boolean, default: true },
});

/** Settings the Owner controls (spec "Settings"). Every field has a default. */
const settingsSchema = new Schema(
  {
    defaultLang: langField,
    colors: {
      type: new Schema(
        { primary: { type: String, default: '#c2410c' }, accent: { type: String, default: '#facc15' } },
        { _id: false },
      ),
      required: true,
      default: () => ({}),
    },
    amountChipsPaise: { type: [Number], default: () => [...DEFAULT_AMOUNT_CHIPS_PAISE] },
    receiptFooter: { type: trilingualTextSchema, required: true, default: () => ({}) },
    templateSet: { type: String, enum: ['AUTO', 'GANPATI', 'DEVI', 'GENERIC'], default: 'AUTO' },
    areas: { type: [areaSchema], default: [] },
    transparency: {
      type: new Schema(
        { enabled: { type: Boolean, default: false }, showAmounts: { type: Boolean, default: false } },
        { _id: false },
      ),
      required: true,
      default: () => ({}),
    },
    collectorQrMinutes: { type: Number, default: 15, min: 2, max: 120 },
  },
  { _id: false },
);

const mandalSchema = new Schema(
  {
    slug: { type: String, required: true, trim: true, lowercase: true },
    slugAliases: { type: [String], default: undefined }, // old slugs keep printed posters working
    code: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z]{2,6}$/ },
    name: { type: bilingualNameSchema, required: true },
    type: { type: String, enum: [...MANDAL_TYPES], required: true },
    establishedYear: { type: Number, min: 1800, max: 2100 },
    address: {
      line1: { type: String, default: '' },
      line2: { type: String, default: '' },
      area: { type: String, default: '' },
      city: { type: String, default: '' },
      district: { type: String, default: '' },
      state: { type: String, default: 'Maharashtra' },
      pincode: { type: String, default: '', match: /^(\d{6})?$/ },
    },
    president: { type: personSchema, default: () => ({}) },
    treasurer: { type: personSchema, default: () => ({}) },
    logo: { key: { type: String, default: '' }, updatedAt: { type: Date } },
    registration: {
      kind: { type: String, enum: ['TRUST_REG', 'PERMISSION_41C', 'SOCIETY_REG', 'OTHER'], default: 'OTHER' },
      number: { type: String, default: '' },
      issuedBy: { type: String, default: '' },
      issuedOn: { type: Date },
      validTill: { type: Date },
      documents: { type: [documentSchema], default: [] },
    },
    status: { type: String, enum: [...MANDAL_STATUSES], default: 'PENDING' },
    statusReason: { type: String, default: '' },
    statusChangedAt: { type: Date },
    statusChangedBy: { type: ObjectId },
    review: { type: [reviewEntrySchema], default: [] },
    plan: {
      planId: { type: ObjectId, ref: 'Plan' },
      subscriptionId: { type: ObjectId, ref: 'Subscription' },
      validFrom: { type: Date },
      validTill: { type: Date },
    },
    payment: {
      mode: { type: String, enum: ['OWN_ACCOUNT', 'SPLIT'], default: 'OWN_ACCOUNT' },
      provider: { type: String, enum: ['razorpay'], default: 'razorpay' },
      platformFeeBps: { type: Number, default: 0, min: 0, max: 10_000 }, // Mode B only
    },
    billing: {
      legalName: { type: String, default: '' },
      gstin: { type: String, default: '' },
      address: { type: String, default: '' },
      stateCode: { type: String, default: '' },
    },
    settings: { type: settingsSchema, required: true, default: () => ({}) },
    featuredCampaignId: { type: ObjectId, ref: 'Campaign' },
    createdVia: { type: String, enum: ['APPLICATION', 'ADMIN'], default: 'APPLICATION' },
    createdBy: { type: ObjectId },
    approvedAt: { type: Date },
    approvedBy: { type: ObjectId },
  },
  schemaOptions('mandals'),
);

mandalSchema.index({ slug: 1 }, { unique: true });
mandalSchema.index({ slugAliases: 1 }, { unique: true, sparse: true });
mandalSchema.index({ code: 1 }, { unique: true });
mandalSchema.index({ status: 1, createdAt: -1 });
mandalSchema.index({ status: 1, 'plan.validTill': 1 });
mandalSchema.index({ 'address.city': 1 });

export type Mandal = InferSchemaType<typeof mandalSchema>;
export type MandalDoc = HydratedDocument<Mandal>;
export const MandalModel = model('Mandal', mandalSchema);
