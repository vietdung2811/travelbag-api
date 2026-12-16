import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  FriendTripInvitation,
  FriendTripInvitationDocument,
} from './friend-trip-invitation.schema';

export type NewFriendTripInvitation = {
  id: string;
  tripId: string;
  senderId: string;
  recipientId: string;
  expiresAt: Date;
  accepted: boolean;
  round: string;
};

@Injectable()
export class FriendTripInvitationsRepository {
  constructor(
    @InjectModel(FriendTripInvitation.name)
    private readonly model: Model<FriendTripInvitationDocument>,
  ) {}

  async get(
    id: string,
    recipientId: string,
  ): Promise<FriendTripInvitationDocument | null> {
    return this.model.findOne({ id, recipientId }).exec();
  }

  async list(recipientId: string): Promise<FriendTripInvitationDocument[]> {
    return this.model.find({ recipientId }).sort({ createdAt: -1 }).exec();
  }

  async save(input: NewFriendTripInvitation): Promise<void> {
    await this.model
      .updateOne({ id: input.id }, { $set: input }, { upsert: true })
      .exec();
  }

  async markAccepted(id: string, recipientId: string): Promise<void> {
    await this.model
      .updateOne({ id, recipientId }, { $set: { accepted: true } })
      .exec();
  }

  async delete(id: string, recipientId: string): Promise<void> {
    await this.model.deleteOne({ id, recipientId }).exec();
  }
}
