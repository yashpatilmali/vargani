// Refresh-token sessions for members and staff.
// Only a SHA-256 hash of the token is stored. Each refresh replaces the token (rotation);
// presenting an already-replaced token revokes the whole family (theft detection).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { ObjectId, schemaOptions } from './_common';

const sessionSchema = new Schema(
  {
    subjectType: { type: String, enum: ['USER', 'STAFF'], required: true },
    subjectId: { type: ObjectId, required: true },
    client: { type: String, enum: ['WEB', 'ADMIN', 'MOBILE'], required: true },
    familyId: { type: String, required: true },
    tokenHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    replacedByHash: { type: String },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '', maxlength: 500 },
  },
  schemaOptions('sessions'),
);

sessionSchema.index({ tokenHash: 1 }, { unique: true });
sessionSchema.index({ subjectType: 1, subjectId: 1 });
sessionSchema.index({ familyId: 1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB deletes expired sessions

export type Session = InferSchemaType<typeof sessionSchema>;
export type SessionDoc = HydratedDocument<Session>;
export const SessionModel = model('Session', sessionSchema);
