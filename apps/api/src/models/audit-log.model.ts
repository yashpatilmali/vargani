// Append-only log of sensitive actions. The application never updates or deletes these.
// mandalId is null for platform-only actions (for example a staff login).
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { actorSchema, ObjectId } from './_common';

const auditLogSchema = new Schema(
  {
    mandalId: { type: ObjectId, default: null },
    actor: { type: actorSchema, required: true },
    action: { type: String, required: true }, // "donation.void", "mandal.suspend", "support.view_start", ...
    target: { type: { type: String, default: '' }, id: { type: String, default: '' } },
    reason: { type: String, default: '', maxlength: 2000 },
    changes: { before: { type: Schema.Types.Mixed }, after: { type: Schema.Types.Mixed } }, // personal data redacted
    meta: {
      ip: { type: String, default: '' },
      userAgent: { type: String, default: '' },
      supportSessionId: { type: ObjectId },
    },
  },
  { collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ mandalId: 1, createdAt: -1 });
auditLogSchema.index({ 'actor.id': 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });

export type AuditLog = InferSchemaType<typeof auditLogSchema>;
export type AuditLogDoc = HydratedDocument<AuditLog>;
export const AuditLogModel = model('AuditLog', auditLogSchema);
