// WhatsApp, SMS, email and push templates, managed by the Super Admin (Phase 4).
// One document per key x channel x festival x language.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { LANGS } from '@vargani/shared';
import { ObjectId, schemaOptions } from './_common';

const messageTemplateSchema = new Schema(
  {
    key: { type: String, required: true }, // DONATION_RECEIPT, PAYMENT_REQUEST, MANDAL_APPROVED, ...
    channel: { type: String, enum: ['WHATSAPP', 'SMS', 'EMAIL', 'PUSH'], required: true },
    festival: { type: String, enum: ['GANPATI', 'DEVI', 'GENERIC'], default: 'GENERIC' },
    lang: { type: String, enum: [...LANGS], required: true },
    body: { type: String, required: true, maxlength: 4000 }, // uses {{1}}, {{2}}, ...
    variables: { type: [String], default: [] }, // what {{1}}, {{2}}, ... mean, in order
    buttonUrlTemplate: { type: String, default: '' }, // for example https://<domain>/r/{{1}}
    provider: {
      whatsappName: { type: String, default: '' },
      whatsappLang: { type: String, default: '' },
      dltTemplateId: { type: String, default: '' },
      dltSenderId: { type: String, default: '' },
    },
    status: { type: String, enum: ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'], default: 'DRAFT' },
    version: { type: Number, default: 1 },
    updatedBy: { type: ObjectId },
  },
  schemaOptions('message_templates'),
);

messageTemplateSchema.index({ key: 1, channel: 1, festival: 1, lang: 1 }, { unique: true });

export type MessageTemplate = InferSchemaType<typeof messageTemplateSchema>;
export type MessageTemplateDoc = HydratedDocument<MessageTemplate>;
export const MessageTemplateModel = model('MessageTemplate', messageTemplateSchema);
