// Registry of gateway UPI QR codes: single-use collector QRs and multi-use counter QRs.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const qrCodeSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    campaignId: { type: ObjectId, ref: 'Campaign', required: true },
    provider: { type: String, required: true },
    gatewayQrId: { type: String, required: true },
    kind: { type: String, enum: ['COLLECTOR', 'COUNTER'], required: true },
    usage: { type: String, enum: ['SINGLE_USE', 'MULTIPLE_USE'], required: true },
    amountPaise: { type: Number, default: null }, // null for counter QRs (any amount)
    upiString: { type: String, default: '' }, // raw upi://pay?... used to draw our own QR
    imageUrl: { type: String, default: '' },
    status: { type: String, enum: ['ACTIVE', 'PAID', 'EXPIRED', 'CLOSED'], default: 'ACTIVE' },
    closeBy: { type: Date },
    closedAt: { type: Date },
    closeReason: { type: String, default: '' },
    donationId: { type: ObjectId, ref: 'Donation' },
    createdBy: { type: ObjectId, ref: 'User' },
    receivedPaise: { type: Number, default: 0 },
    receivedCount: { type: Number, default: 0 },
  },
  schemaOptions('qr_codes'),
);

qrCodeSchema.plugin(tenantScoped);
// Global on purpose: routes an incoming qr_code.credited webhook to its mandal.
qrCodeSchema.index({ provider: 1, gatewayQrId: 1 }, { unique: true });
qrCodeSchema.index({ mandalId: 1, kind: 1, status: 1 });
qrCodeSchema.index({ mandalId: 1, createdBy: 1, createdAt: -1 });

export type QrCode = InferSchemaType<typeof qrCodeSchema>;
export type QrCodeDoc = HydratedDocument<QrCode>;
export const QrCodeModel = model('QrCode', qrCodeSchema);
