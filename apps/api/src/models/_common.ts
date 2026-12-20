// Building blocks reused by several models.
import { Schema } from 'mongoose';
import { LANGS } from '@vargani/shared';

export const ObjectId = Schema.Types.ObjectId;

/** Standard options: createdAt/updatedAt and an explicit snake_case collection name. */
export function schemaOptions(collection: string) {
  return { timestamps: true, collection } as const;
}

/** Names stored twice: Devanagari (shown for mr and hi) and English (shown for en). */
export const bilingualNameSchema = new Schema(
  {
    deva: { type: String, required: true, trim: true, maxlength: 200 },
    en: { type: String, required: true, trim: true, maxlength: 200 },
  },
  { _id: false },
);

/** Free text written once per language, for example the receipt footer. */
export const trilingualTextSchema = new Schema(
  {
    mr: { type: String, default: '', maxlength: 1000 },
    hi: { type: String, default: '', maxlength: 1000 },
    en: { type: String, default: '', maxlength: 1000 },
  },
  { _id: false },
);

/** Who did something, copied at the time so later name changes do not rewrite history. */
export const actorSchema = new Schema(
  {
    type: { type: String, enum: ['MEMBER', 'STAFF', 'SYSTEM', 'DONOR'], required: true },
    id: { type: ObjectId },
    name: { type: String, default: '' },
    role: { type: String, default: '' },
  },
  { _id: false },
);

export const langField = { type: String, enum: [...LANGS], default: 'mr' } as const;
