// Notices from the platform to mandals, written in all three languages.
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { ObjectId, schemaOptions, trilingualTextSchema } from './_common';

const announcementSchema = new Schema(
  {
    title: { type: trilingualTextSchema, required: true },
    body: { type: trilingualTextSchema, required: true },
    audience: { type: String, enum: ['ALL', 'ACTIVE', 'PENDING'], default: 'ALL' },
    startsAt: { type: Date, default: () => new Date() },
    endsAt: { type: Date },
    status: { type: String, enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'], default: 'DRAFT' },
    createdBy: { type: ObjectId },
  },
  schemaOptions('announcements'),
);

announcementSchema.index({ status: 1, startsAt: -1 });

export type Announcement = InferSchemaType<typeof announcementSchema>;
export type AnnouncementDoc = HydratedDocument<Announcement>;
export const AnnouncementModel = model('Announcement', announcementSchema);
