import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  SocialComment,
  SocialDay,
  SocialPhotoMetadata,
  SocialPost,
  SocialPostDocument,
} from './social-post.schema';

export type NewSocialPost = {
  id: string;
  order: string;
  authorId: string;
  authorName: string;
  sourceTripId: string;
  title: string;
  caption: string;
  memberCount: number | null;
  published: boolean;
  version: number;
  days: SocialDay[];
  photoIds: string[];
  photoAuthorIds: string[];
  photos: SocialPhotoMetadata[];
  selectedMemoryIds: string[];
  likedBy: string[];
  savedBy: string[];
  comments: SocialComment[];
  deletedCommentIds: string[];
};

export type SocialPostMutation = {
  caption: string;
  published: boolean;
  likedBy: string[];
  savedBy: string[];
  comments: SocialComment[];
  deletedCommentIds: string[];
};

export type SocialFeedFilter = 'recent' | 'saved' | 'mine';

@Injectable()
export class SocialRepository {
  constructor(
    @InjectModel(SocialPost.name)
    private readonly model: Model<SocialPostDocument>,
  ) {}

  findById(id: string): Promise<SocialPostDocument | null> {
    return this.model.findOne({ id }).exec();
  }

  async create(input: NewSocialPost): Promise<SocialPostDocument | null> {
    try {
      return await this.model.create(input);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return null;
      }
      throw error;
    }
  }

  list(
    userId: string,
    filter: SocialFeedFilter,
    cursor: string | null,
    limit: number,
    blockedAuthorIds: string[],
  ): Promise<SocialPost[]> {
    const query: Record<string, unknown> = { published: true };
    if (filter === 'saved') {
      query.savedBy = userId;
    }
    if (filter === 'mine') {
      query.authorId = userId;
    }
    if (blockedAuthorIds.length > 0) {
      query.authorId =
        filter === 'mine'
          ? { $eq: userId, $nin: blockedAuthorIds }
          : { $nin: blockedAuthorIds };
    }
    if (cursor !== null) {
      query.order = { $lt: cursor };
    }
    return this.model
      .find(query)
      .sort({ order: -1 })
      .limit(limit)
      .lean<SocialPost[]>()
      .exec();
  }

  getFeedPosts(
    ids: string[],
    blockedAuthorIds: string[],
  ): Promise<SocialPost[]> {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }
    const query: Record<string, unknown> = {
      id: { $in: ids },
      published: true,
    };
    if (blockedAuthorIds.length > 0) {
      query.authorId = { $nin: blockedAuthorIds };
    }
    return this.model.find(query).limit(100).lean<SocialPost[]>().exec();
  }

  replaceWithVersion(
    id: string,
    expectedVersion: number,
    mutation: SocialPostMutation,
  ): Promise<SocialPostDocument | null> {
    return this.model
      .findOneAndUpdate(
        { id, version: expectedVersion },
        {
          $set: {
            caption: mutation.caption,
            published: mutation.published,
            likedBy: mutation.likedBy,
            savedBy: mutation.savedBy,
            comments: mutation.comments,
            deletedCommentIds: mutation.deletedCommentIds,
          },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .exec();
  }

  findCommunityByAuthors(
    authorIds: string[],
    limit: number,
  ): Promise<SocialPost[]> {
    if (authorIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.model
      .find({
        authorId: { $in: authorIds },
        published: true,
        'days.stops.0': { $exists: true },
      })
      .sort({ order: -1 })
      .limit(limit)
      .lean<SocialPost[]>()
      .exec();
  }

  async findCommunityPopular(
    since: Date,
    excludedAuthorIds: string[],
    limit: number,
  ): Promise<SocialPost[]> {
    const minOrder = Types.ObjectId.createFromTime(
      Math.floor(since.getTime() / 1000),
    ).toHexString();

    const match: Record<string, unknown> = {
      published: true,
      order: { $gte: minOrder },
      'days.stops.0': { $exists: true },
    };

    if (excludedAuthorIds.length > 0) {
      match.authorId = { $nin: excludedAuthorIds };
    }

    const sizeOf = (field: string) => ({
      $size: { $ifNull: [`$${field}`, []] },
    });

    return this.model
      .aggregate<SocialPost>([
        { $match: match },
        {
          $addFields: {
            _communityScore: {
              $add: [
                sizeOf('likedBy'),
                { $multiply: [2, sizeOf('comments')] },
                { $multiply: [2, sizeOf('savedBy')] },
              ],
            },
          },
        },
        { $match: { _communityScore: { $gt: 0 } } },
        { $sort: { _communityScore: -1, order: -1 } },
        { $limit: limit },
        { $project: { _communityScore: 0 } },
      ])
      .exec();
  }
}
