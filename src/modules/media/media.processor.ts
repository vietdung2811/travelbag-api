import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { generateVariants, InvalidImageError } from './image-variants';
import {
  MAX_PROCESSING_ATTEMPTS,
  PROCESSING_LEASE_MS,
} from './media.constants';
import { MediaRepository } from './media.repository';
import type { JobOutcome, MediaJob } from './media.queue';
import { R2Service, StoredObjectChangedError } from './r2.service';

@Injectable()
export class MediaProcessor {
  private readonly logger = new Logger(MediaProcessor.name);

  constructor(
    private readonly media: MediaRepository,
    private readonly storage: R2Service,
  ) {}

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
      return 'done';
    } catch (error) {
      return this.handleFailure(claimed.id, leaseId, claimed.attempts, error);
    }
  }

  private async handleFailure(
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
      this.logger.warn(`Media ${mediaId} failed: ${errorCode}`);
      return 'failed';
    }

    if (attempts >= MAX_PROCESSING_ATTEMPTS) {
      await this.media.markFailed(mediaId, leaseId, 'PROCESSING_FAILED');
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
