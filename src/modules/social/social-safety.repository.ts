import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  BlockedAuthor,
  BlockedAuthorDocument,
  SocialReport,
  SocialReportDocument,
} from './social-safety.schema';

export type NewSocialReport = {
  reportKey: string;
  reporterId: string;
  postId: string;
  reason: string;
};

const pairIdOf = (userId: string, authorId: string): string =>
  `${userId}:${authorId}`;

@Injectable()
export class SocialSafetyRepository {
  constructor(
    @InjectModel(BlockedAuthor.name)
    private readonly blocked: Model<BlockedAuthorDocument>,
    @InjectModel(SocialReport.name)
    private readonly reports: Model<SocialReportDocument>,
  ) {}

  async blockedAuthorIds(userId: string): Promise<string[]> {
    const rows = await this.blocked
      .find({ userId })
      .select('authorId')
      .lean()
      .exec();
    return rows.map((row) => row.authorId);
  }

  async isBlocked(userId: string, authorId: string): Promise<boolean> {
    const existing = await this.blocked
      .exists({ pairId: pairIdOf(userId, authorId) })
      .exec();
    return existing !== null;
  }

  async setBlocked(
    userId: string,
    authorId: string,
    active: boolean,
  ): Promise<boolean> {
    const pairId = pairIdOf(userId, authorId);
    if (!active) {
      const deleted = await this.blocked.deleteOne({ pairId }).exec();
      return deleted.deletedCount === 1;
    }

    try {
      const result = await this.blocked
        .updateOne(
          { pairId },
          { $setOnInsert: { pairId, userId, authorId } },
          { upsert: true },
        )
        .exec();
      return result.upsertedCount === 1;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return false;
      }
      throw error;
    }
  }

  async createReport(input: NewSocialReport): Promise<boolean> {
    try {
      await this.reports.create(input);
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return false;
      }
      throw error;
    }
  }
}
