// GST invoices for subscriptions (platform billing, not donations).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const partySchema = new Schema(
  {
    legalName: { type: String, default: '' },
    gstin: { type: String, default: '' },
    address: { type: String, default: '' },
    stateCode: { type: String, default: '' },
  },
  { _id: false },
);

const invoiceSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    number: { type: String, required: true }, // "VG/2026-27/000123"
    financialYear: { type: String, required: true }, // "2026-27"
    subscriptionId: { type: ObjectId, ref: 'Subscription', required: true },
    seller: { type: partySchema, required: true },
    buyer: { type: partySchema, required: true },
    placeOfSupply: { type: String, default: '' },
    sacCode: { type: String, default: '' },
    lines: {
      type: [new Schema({ description: String, taxablePaise: Number }, { _id: false })],
      default: [],
    },
    taxablePaise: { type: Number, required: true },
    cgstPaise: { type: Number, default: 0 },
    sgstPaise: { type: Number, default: 0 },
    igstPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true },
    issuedAt: { type: Date, default: () => new Date() },
    pdfKey: { type: String, default: '' },
    status: { type: String, enum: ['ISSUED', 'CANCELLED'], default: 'ISSUED' },
  },
  schemaOptions('invoices'),
);

invoiceSchema.plugin(tenantScoped);
invoiceSchema.index({ mandalId: 1, issuedAt: -1 });
// Global on purpose: invoice numbers are unique platform-wide, and GST reports span mandals.
invoiceSchema.index({ number: 1 }, { unique: true });
invoiceSchema.index({ financialYear: 1, issuedAt: 1 });

export type Invoice = InferSchemaType<typeof invoiceSchema>;
export type InvoiceDoc = HydratedDocument<Invoice>;
export const InvoiceModel = model('Invoice', invoiceSchema);
