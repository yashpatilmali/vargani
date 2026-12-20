// The ledger: one document per receipt.
//
// Rules (spec "Ledger rules"):
// - A confirmed (SUCCESS) donation is never edited or deleted. All changes go through
//   modules/donations/ledger.service.ts, which only performs allowed state transitions.
// - Corrections are a VOID with a reason plus a new replacement entry.
// - The donor and mandal details are copied at confirmation (donor, snapshot), so a receipt
//   never changes later.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { DONATION_SOURCES, DONATION_STATUSES, LANGS, PAYMENT_METHODS } from '@vargani/shared';
import { tenantScoped } from '../db/tenant-plugin';
import { bilingualNameSchema, ObjectId, schemaOptions, trilingualTextSchema } from './_common';

const donationSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    campaignId: { type: ObjectId, ref: 'Campaign', required: true },
    donorId: { type: ObjectId, ref: 'Donor' },
    kind: { type: String, enum: ['MONEY', 'IN_KIND'], default: 'MONEY' },
    source: { type: String, enum: [...DONATION_SOURCES], required: true },
    method: { type: String, enum: [...PAYMENT_METHODS] }, // set on confirmation for online payments
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
      validate: { validator: Number.isSafeInteger, message: 'amountPaise must be a whole number' },
    },
    status: { type: String, enum: [...DONATION_STATUSES], default: 'PENDING' },

    // Donor details as typed for this donation.
    donor: {
      name: { type: String, trim: true, default: '', maxlength: 120 },
      nameSearch: { type: String, default: '' },
      mobile: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      areaId: { type: ObjectId },
      areaName: { type: String, default: '' },
      address: { type: String, default: '', maxlength: 300 },
      lang: { type: String, enum: [...LANGS], default: 'mr' },
    },

    // Frozen at confirmation for the receipt.
    snapshot: {
      mandalName: { type: bilingualNameSchema },
      logoKey: { type: String, default: '' },
      campaignName: { type: bilingualNameSchema },
      receiptFooter: { type: trilingualTextSchema },
      collectorName: { type: String, default: '' },
    },

    receipt: {
      seq: { type: Number },
      number: { type: String }, // "DGM-2027-000123"
      publicId: { type: String }, // unguessable id for the public receipt page
      issuedAt: { type: Date },
    },
    confirmedAt: { type: Date },
    collectedBy: { userId: { type: ObjectId }, name: { type: String, default: '' } },

    gateway: {
      provider: { type: String },
      mode: { type: String, enum: ['OWN_ACCOUNT', 'SPLIT'] },
      orderId: { type: String },
      paymentId: { type: String },
      qrCodeId: { type: String },
      paymentLinkId: { type: String },
      vpa: { type: String },
      rrn: { type: String }, // UPI reference shown on the receipt
      lastError: { type: String },
    },
    // "razorpay:pay_X". Unique, so one gateway payment can confirm only one donation.
    // On a void with replacement it moves to the replacement entry.
    gatewayPaymentKey: { type: String },

    cash: {
      state: { type: String, enum: ['WITH_COLLECTOR', 'HANDED_OVER'] },
      handoverId: { type: ObjectId },
      handedOverAt: { type: Date },
    },
    cheque: {
      number: { type: String },
      bankName: { type: String },
      date: { type: Date },
      state: { type: String, enum: ['RECEIVED', 'CLEARED', 'BOUNCED'] },
    },

    consent: { noticeVersion: { type: String, default: '' }, at: { type: Date } },
    showOnWall: { type: Boolean, default: false },

    void: {
      reason: { type: String },
      by: { type: ObjectId },
      at: { type: Date },
      replacementId: { type: ObjectId },
    },
    correctionOf: { type: ObjectId }, // set on a replacement entry
    refund: {
      amountPaise: { type: Number },
      gatewayRefundId: { type: String },
      status: { type: String },
      reason: { type: String },
      by: { type: ObjectId },
      at: { type: Date },
    },
    flags: {
      type: [String],
      enum: ['LATE_PAYMENT', 'POSSIBLE_DUPLICATE', 'DONOR_PENDING', 'RECONCILED', 'REFUNDED_OUTSIDE_APP'],
      default: [],
    },
    notify: {
      state: { type: String, enum: ['PENDING', 'QUEUED', 'DONE', 'SKIPPED'] },
      lastAttemptAt: { type: Date },
    },
    clientRef: { type: String }, // client-generated id: makes offline cash entries idempotent
    statusTokenHash: { type: String }, // for the donor's thank-you page polling (Phase 3)
    expiresAt: { type: Date }, // while PENDING
    createdBy: {
      type: { type: String, enum: ['DONOR', 'MEMBER', 'SYSTEM'], default: 'SYSTEM' },
      userId: { type: ObjectId },
    },
  },
  schemaOptions('donations'),
);

donationSchema.plugin(tenantScoped);

// Feed, lists, filters and reports.
donationSchema.index({ mandalId: 1, campaignId: 1, confirmedAt: -1 });
donationSchema.index({ mandalId: 1, campaignId: 1, status: 1, confirmedAt: -1 });
donationSchema.index(
  { mandalId: 1, campaignId: 1, 'receipt.seq': 1 },
  { unique: true, partialFilterExpression: { 'receipt.seq': { $type: 'number' } } },
);
donationSchema.index({ mandalId: 1, 'receipt.number': 1 }, { partialFilterExpression: { 'receipt.number': { $type: 'string' } } });
donationSchema.index({ mandalId: 1, campaignId: 1, 'collectedBy.userId': 1, 'cash.state': 1 });
donationSchema.index({ mandalId: 1, campaignId: 1, 'donor.nameSearch': 1 });
donationSchema.index({ mandalId: 1, donorId: 1, confirmedAt: -1 });
donationSchema.index({ mandalId: 1, campaignId: 1, showOnWall: 1, confirmedAt: -1 });
// Gateway lookups.
for (const path of ['gateway.orderId', 'gateway.qrCodeId', 'gateway.paymentLinkId', 'gateway.paymentId']) {
  donationSchema.index({ mandalId: 1, [path]: 1 }, { partialFilterExpression: { [path]: { $type: 'string' } } });
}
donationSchema.index({ mandalId: 1, clientRef: 1 }, { unique: true, partialFilterExpression: { clientRef: { $type: 'string' } } });
// Global on purpose (see docs/PLAN.md section 4).
donationSchema.index(
  { 'receipt.publicId': 1 },
  { unique: true, partialFilterExpression: { 'receipt.publicId': { $type: 'string' } } },
);
donationSchema.index(
  { gatewayPaymentKey: 1 },
  { unique: true, partialFilterExpression: { gatewayPaymentKey: { $type: 'string' } } },
);
donationSchema.index({ 'notify.state': 1, confirmedAt: 1 }, { partialFilterExpression: { 'notify.state': 'PENDING' } });
donationSchema.index({ status: 1, expiresAt: 1 }, { partialFilterExpression: { status: 'PENDING' } });

export type Donation = InferSchemaType<typeof donationSchema>;
export type DonationDoc = HydratedDocument<Donation>;
export const DonationModel = model('Donation', donationSchema);
