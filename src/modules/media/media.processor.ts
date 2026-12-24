import { Injectable, Logger, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { generateVariants, InvalidImageError } from './image-variants';
import {
  MAX_PROCESSING_ATTEMPTS,
  PROCESSING_LEASE_MS,
} from './media.constants';
import { MediaRepository } from './media.repository';
import type { JobOutcome, MediaJob, MediaQueue } from './media.queue';
import { R2Service, StoredObjectChangedError } from './r2.service';

const STUCK_PENDING_THRESHOLD_MS = 5 * 60_000;

@Injectable()
export class MediaProcessor {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(
    private readonly media: MediaRepository,
    private readonly storage: R2Service,
    @Optional() private readonly realtime?: RealtimeEventsService,
  ) {}

  async recoverStuckJobs(queue: MediaQueue): Promise<number> {
    const now = new Date();
    const olderThan = new Date(now.getTime() - STUCK_PENDING_THRESHOLD_MS);
    const stuck = await this.media.findStuckJobs(olderThan, now);
    if (stuck.length === 0) {
      return 0;
    }

    let republished = 0;
    for (const item of stuck) {
      await queue.publish({ mediaId: item.id, ownerId: item.ownerId });
      republished += 1;
    }
    this.logger.log(`Recovered ${republished} stuck media job(s) on startup`);
    return republished;
  }

  async process(job: MediaJob): Promise<JobOutcome> {
    const leaseId = randomUUID();
    const claimed = await this.media.claim(
      job.mediaId,
      job.ownerId,
      leaseId,
      new Date(Date.now() + PROCESSING_LEASE_MS),
      new Date(),
    );

    if (!claimed) {
      return 'done';
    }

    try {
      const original = await this.storage.download(
        job.ownerId,
        claimed.id,
        claimed.sourceETag,
      );
      const variants = await generateVariants(original, claimed.contentType);
      const processedPrefix = await this.storage.writeProcessed(
        job.ownerId,
        claimed.id,
        leaseId,
        claimed.contentType,
        variants.original,
        variants,
      );

      await this.media.markReady(claimed.id, leaseId, {
        width: variants.width,
        height: variants.height,
        processedPrefix,
      });
      await this.realtime?.emitUserEvent(job.ownerId, 'media:ready', {
        mediaId: claimed.id,
        status: 'ready',
        errorCode: null,
      });
      return 'done';
    } catch (error) {
      return this.handleFailure(
        job.ownerId,
        claimed.id,
        leaseId,
        claimed.attempts,
        error,
      );
    }
  }

  private async handleFailure(
    ownerId: string,
    mediaId: string,
    leaseId: string,
    attempts: number,
    error: unknown,
  ): Promise<JobOutcome> {
    if (
      error instanceof InvalidImageError ||
      error instanceof StoredObjectChangedError
    ) {
      const errorCode =
        error instanceof StoredObjectChangedError
          ? 'SOURCE_CHANGED'
          : 'INVALID_IMAGE';
      await this.media.markFailed(mediaId, leaseId, errorCode);
      await this.realtime?.emitUserEvent(ownerId, 'media:ready', {
        mediaId,
        status: 'failed',
        errorCode,
      });
      this.logger.warn(`Media ${mediaId} failed: ${errorCode}`);
      return 'failed';
    }

    if (attempts >= MAX_PROCESSING_ATTEMPTS) {
      await this.media.markFailed(mediaId, leaseId, 'PROCESSING_FAILED');
      await this.realtime?.emitUserEvent(ownerId, 'media:ready', {
        mediaId,
        status: 'failed',
        errorCode: 'PROCESSING_FAILED',
      });
      this.logger.error(
        `Media ${mediaId} failed after ${attempts} attempts: ${this.messageOf(error)}`,
      );
      return 'failed';
    }

    await this.media.release(mediaId, leaseId);
    this.logger.warn(
      `Media ${mediaId} will retry (${attempts}/${MAX_PROCESSING_ATTEMPTS}): ${this.messageOf(error)}`,
    );
    return 'retry';
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
