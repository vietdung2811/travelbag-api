import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Friendship, FriendshipDocument } from './friendship.schema';

export type NewFriendship = {
  pairId: string;
  fromId: string;
  toId: string;
  accepted: boolean;
  revision: string;
};

@Injectable()
export class FriendsRepository {
  constructor(
    @InjectModel(Friendship.name)
    private readonly model: Model<FriendshipDocument>,
  ) {}

  async get(pairId: string): Promise<FriendshipDocument | null> {
    return this.model.findOne({ pairId }).exec();
  }

  async listForUser(userId: string): Promise<FriendshipDocument[]> {
    return this.model
      .find({ $or: [{ fromId: userId }, { toId: userId }] })
      .sort({ updatedAt: -1 })
      .exec();
  }

  async create(input: NewFriendship): Promise<FriendshipDocument | null> {
    try {
      return await this.model.create(input);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return null;
      }
      throw error;
    }
  }

  async accept(
    pairId: string,
    revision: string,
    nextRevision: string,
  ): Promise<FriendshipDocument | null> {
    return this.model
      .findOneAndUpdate(
        { pairId, revision, accepted: false },
        { $set: { accepted: true, revision: nextRevision } },
        { new: true },
      )
      .exec();
  }

  async remove(pairId: string, revision: string): Promise<boolean> {
    const result = await this.model.deleteOne({ pairId, revision }).exec();
    return result.deletedCount === 1;
  }
}
