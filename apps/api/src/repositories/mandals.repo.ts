// Mandals are the tenant root and are looked up by _id or slug.
import { trusted, type Types } from 'mongoose';
import { MandalModel, type MandalDoc } from '../models';

export const mandalsRepo = {
  findById(id: Types.ObjectId | string): Promise<MandalDoc | null> {
    return MandalModel.findById(id).exec();
  },

  findManyByIds(ids: Types.ObjectId[]): Promise<MandalDoc[]> {
    return MandalModel.find({ _id: trusted({ $in: ids }) }).exec();
  },

  /** Finds a mandal by its current slug or an old one (printed posters keep working). */
  findBySlug(slug: string): Promise<MandalDoc | null> {
    return MandalModel.findOne({ $or: [{ slug }, { slugAliases: slug }] }).exec();
  },
};
