// A mandal's payment-gateway connection and secrets. Kept apart from the mandal document,
// which is read often and partly shown publicly. All secrets are encrypted (lib/crypto.ts).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantScoped } from '../db/tenant-plugin';
import { ObjectId, schemaOptions } from './_common';

const gatewayAccountSchema = new Schema(
  {
    mandalId: { type: ObjectId, ref: 'Mandal', required: true },
    provider: { type: String, enum: ['razorpay', 'fake'], required: true },
    mode: { type: String, enum: ['OWN_ACCOUNT', 'SPLIT'], default: 'OWN_ACCOUNT' },
    connection: { type: String, enum: ['API_KEYS', 'OAUTH'], default: 'API_KEYS' },
    keyId: { type: String, default: '' }, // public key id, shown to Checkout
    keySecretEnc: { type: String, default: '' },
    oauth: {
      merchantId: { type: String },
      accessTokenEnc: { type: String },
      refreshTokenEnc: { type: String },
      expiresAt: { type: Date },
    },
    linkedAccountId: { type: String }, // Razorpay Route account for Mode B
    webhook: {
      pathKey: { type: String, required: true }, // random; our webhook URL is /webhooks/razorpay/m/<pathKey>
      secretEnc: { type: String, required: true },
      previousSecretEnc: { type: String }, // still accepted for 24 h after a rotation
      rotatedAt: { type: Date },
      lastEventAt: { type: Date },
    },
    capabilities: {
      qrCodes: { type: Boolean, default: false },
      qrImageContent: { type: Boolean, default: false },
      paymentLinks: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['NOT_CONNECTED', 'CONNECTED', 'VERIFIED', 'ERROR'], default: 'NOT_CONNECTED' },
    lastVerifiedAt: { type: Date },
    lastError: { type: String, default: '' },
  },
  schemaOptions('gateway_accounts'),
);

gatewayAccountSchema.plugin(tenantScoped);
gatewayAccountSchema.index({ mandalId: 1, provider: 1 }, { unique: true });
// Global on purpose: route incoming webhooks before the mandal is known.
gatewayAccountSchema.index({ 'webhook.pathKey': 1 }, { unique: true });
gatewayAccountSchema.index(
  { linkedAccountId: 1 },
  { unique: true, partialFilterExpression: { linkedAccountId: { $type: 'string' } } },
);

export type GatewayAccount = InferSchemaType<typeof gatewayAccountSchema>;
export type GatewayAccountDoc = HydratedDocument<GatewayAccount>;
export const GatewayAccountModel = model('GatewayAccount', gatewayAccountSchema);
