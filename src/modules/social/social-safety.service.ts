import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isValidObjectId } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { UsersRepository } from '../users/users.repository';
import {
  BEHAVIOR_EVENT_TYPES,
  BehaviorEventsPublisher,
} from './behavior-events.publisher';
import { ReportPostDto } from './dto/social.dto';
import { SocialSafetyRepository } from './social-safety.repository';
import { SocialRepository } from './social.repository';

const ID_PATTERN = /^[a-zA-Z0-9_-]{8,100}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_REASONS = new Set([
  'spam',
  'harassment',
  'hate',
  'violence',
  'misinformation',
  'other',
]);

@Injectable()
export class SocialSafetyService {
  constructor(
    private readonly posts: SocialRepository,
    private readonly safety: SocialSafetyRepository,
    private readonly users: UsersRepository,
    private readonly events: BehaviorEventsPublisher,
  ) {}

  async setBlocked(
    userId: string,
    authorId: string,
    active: boolean,
  ): Promise<void> {
    this.validateId(authorId);
    if (authorId === userId) {
      throw new ApiError(400, 'SELF_BLOCK', 'You cannot block yourself.');
    }

    const author = isValidObjectId(authorId)
      ? await this.users.findById(authorId)
      : null;
    if (!author) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
    }

    const changed = await this.safety.setBlocked(userId, authorId, active);
    if (!changed) {
      return;
    }

    const now = new Date().toISOString();
    await this.events.publishBestEffort({
      eventId: randomUUID(),
      type: BEHAVIOR_EVENT_TYPES.BlockAuthor,
      actorUserId: userId,
      occurredAt: now,
      receivedAt: now,
      targetUserId: authorId,
      active,
      schemaVersion: 1,
    });
  }

  async report(
    userId: string,
    postId: string,
    input: ReportPostDto,
  ): Promise<void> {
    this.validateId(postId);
    if (!UUID_PATTERN.test(input.id)) {
      throw new ApiError(
        400,
        'INVALID_REPORT_ID',
        'Use a UUID for the report ID.',
      );
    }
    if (!VALID_REASONS.has(input.reason)) {
      throw new ApiError(
        400,
        'INVALID_REPORT_REASON',
        'Choose a valid report reason.',
      );
    }

    const post = await this.posts.findById(postId);
    if (!post || !post.published) {
      throw new ApiError(
        404,
        'POST_UNAVAILABLE',
        'This post is no longer available.',
      );
    }

    const created = await this.safety.createReport({
      reportKey: `${userId}:${input.id}`,
      reporterId: userId,
      postId,
      reason: input.reason,
    });
    if (!created) {
      return;
    }

    const now = new Date().toISOString();
    await this.events.publishBestEffort({
      eventId: input.id,
      type: BEHAVIOR_EVENT_TYPES.Report,
      actorUserId: userId,
      occurredAt: now,
      receivedAt: now,
      postId,
      reason: input.reason,
      schemaVersion: 1,
    });
  }

  private validateId(id: string): void {
    if (!id || !ID_PATTERN.test(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Use a valid ID.');
    }
  }
}
