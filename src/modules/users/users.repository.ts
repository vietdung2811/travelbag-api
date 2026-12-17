import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { User, UserDocument } from './user.schema';

export type NewUser = {
  email: string;
  normalizedEmail: string;
  passwordHash: string;
};

export type ProfileFields = {
  displayName: string;
  bio: string | null;
  hometown: string | null;
  birthday: string | null;
  avatarPhotoId: string | null;
  hometownPlaceId: string | null;
};

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name) private readonly model: Model<UserDocument>,
  ) {}

  async exists(normalizedEmail: string): Promise<boolean> {
    return (await this.model.exists({ normalizedEmail })) !== null;
  }

  async create(input: NewUser): Promise<UserDocument> {
    return this.model.create(input);
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.model.findById(id).exec();
  }

  async findManyByIds(ids: string[]): Promise<UserDocument[]> {
    const valid = [...new Set(ids)].filter((id) => isValidObjectId(id));
    if (valid.length === 0) {
      return [];
    }
    return this.model.find({ _id: { $in: valid } }).exec();
  }

  async updateProfileWithVersion(
    id: string,
    expectedVersion: number,
    fields: ProfileFields,
  ): Promise<UserDocument | null> {
    const version =
      expectedVersion === 0
        ? {
            $or: [
              { profileVersion: 0 },
              { profileVersion: { $exists: false } },
            ],
          }
        : { profileVersion: expectedVersion };

    return this.model
      .findOneAndUpdate(
        { _id: id, ...version },
        { $set: fields, $inc: { profileVersion: 1 } },
        { new: true },
      )
      .exec();
  }

  async findWithPassword(
    normalizedEmail: string,
  ): Promise<UserDocument | null> {
    return this.model
      .findOne({ normalizedEmail })
      .select('+passwordHash')
      .exec();
  }

  async findByNormalizedEmail(
    normalizedEmail: string,
  ): Promise<UserDocument | null> {
    return this.model.findOne({ normalizedEmail }).exec();
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<boolean> {
    const result = await this.model
      .updateOne({ _id: id }, { $set: { passwordHash } })
      .exec();
    return result.matchedCount > 0;
  }
}
