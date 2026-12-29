import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { Friendship, FriendshipDocument } from '../friends/friendship.schema';
import { pairIdOf } from '../friends/friend-pair';
import { SocialPost, SocialPostDocument } from '../social/social-post.schema';
import { Trip, TripDocument } from '../trips/trip.schema';
import {
  Notification,
  NotificationDocument,
  NotificationKind,
} from './notification.schema';

export type NewNotification = {
  eventId: string;
  recipientId: string;
  actorId: string;
  kind: NotificationKind;
  tripId: string | null;
  postId: string | null;
  title: string | null;
  order: number;
};

@Injectable()
export class NotificationsRepository {
  constructor(
    @InjectModel(Notification.name)
    private readonly model: Model<NotificationDocument>,
    @InjectModel(Trip.name)
    private readonly trips: Model<TripDocument>,
    @InjectModel(Friendship.name)
    private readonly friendships: Model<FriendshipDocument>,
    @InjectModel(SocialPost.name)
    private readonly socialPosts: Model<SocialPostDocument>,
  ) {}

  async insertOnce(input: NewNotification): Promise<boolean> {
    const result = await this.model
      .updateOne(
        { eventId: input.eventId },
        { $setOnInsert: { ...input, readAt: null } },
        { upsert: true },
      )
      .exec();
    return result.upsertedCount === 1;
  }

  async findPage(
    recipientId: string,
    limit: number,
    cursor?: { order: number; id: Types.ObjectId },
  ): Promise<NotificationDocument[]> {
    const filter: Record<string, unknown> = { recipientId };
    if (cursor) {
      filter.$or = [
        { order: { $lt: cursor.order } },
        { order: cursor.order, _id: { $lt: cursor.id } },
      ];
    }
    return this.model
      .find(filter)
      .sort({ order: -1, _id: -1 })
      .limit(limit)
      .exec();
  }

  findOwned(
    id: string,
    recipientId: string,
  ): Promise<NotificationDocument | null> {
    if (!isValidObjectId(id)) {
      return Promise.resolve(null);
    }
    return this.model.findOne({ _id: id, recipientId }).exec();
  }

  countUnread(recipientId: string): Promise<number> {
    return this.model.countDocuments({ recipientId, readAt: null }).exec();
  }

  async markRead(
    id: string,
    recipientId: string,
    now = new Date(),
  ): Promise<boolean> {
    if (!isValidObjectId(id)) {
      return false;
    }
    const existing = await this.model.findOne({ _id: id, recipientId }).exec();
    if (!existing) {
      return false;
    }
    if (existing.readAt === null) {
      await this.model
        .updateOne(
          { _id: id, recipientId, readAt: null },
          { $set: { readAt: now } },
        )
        .exec();
    }
    return true;
  }

  async markAllRead(recipientId: string, now = new Date()): Promise<number> {
    const result = await this.model
      .updateMany({ recipientId, readAt: null }, { $set: { readAt: now } })
      .exec();
    return result.modifiedCount;
  }

  async deleteByEventIds(eventIds: string[]): Promise<number> {
    if (eventIds.length === 0) {
      return 0;
    }
    const result = await this.model
      .deleteMany({ eventId: { $in: eventIds } })
      .exec();
    return result.deletedCount ?? 0;
  }

  findTripById(tripId: string): Promise<TripDocument | null> {
    return this.trips.findOne({ id: tripId }).exec();
  }

  async isAcceptedFriend(userId: string, otherId: string): Promise<boolean> {
    const row = await this.friendships
      .findOne({ pairId: pairIdOf(userId, otherId), accepted: true })
      .exec();
    return row !== null;
  }

  async isPostPublished(postId: string): Promise<boolean> {
    const row = await this.socialPosts
      .exists({ id: postId, published: true })
      .exec();
    return row !== null;
  }
}
