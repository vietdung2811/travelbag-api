import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import {
  MAX_PHOTO_BYTES,
  MEDIA_ID_PATTERN,
  SIGNED_URL_TTL_SECONDS,
  SUPPORTED_CONTENT_TYPES,
  UPLOAD_TTL_MS,
  extensionOf,
} from './media.constants';
import { MediaRepository } from './media.repository';
import { MediaStatus, MediaUploadDocument } from './media.schema';
import { MediaQueue } from './media.queue';
import { R2Service } from './r2.service';

export type UploadSession = {
  mediaId: string;
  uploadId: string;
  putUrl: string;
  method: 'PUT';
  requiredHeaders: Record<string, string>;
  expiresAt: Date;
  statusUrl: string;
};

export type UploadStatus = {
  mediaId: string;
  status: MediaStatus;
  errorCode: string | null;
};

export type PhotoResponse = {
  id: string;
  url: string;
  expiresAt: Date;
  thumbnailUrl: string | null;
  feedUrl: string | null;
  processingStatus: MediaStatus;
};

const createId = (): string => `${randomUUID().replace(/-/g, '')}`;

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);

  constructor(
    private readonly media: MediaRepository,
    private readonly storage: R2Service,
    private readonly queue: MediaQueue,
  ) {}

  async create(
    ownerId: string,
    input: { contentType: string; size: number },
  ): Promise<UploadSession> {
    if (!this.storage.enabled) {
      throw new ApiError(
        503,
        'MEDIA_DISABLED',
        'Photo processing is unavailable.',
      );
    }

    if (input.size < 1 || input.size > MAX_PHOTO_BYTES) {
      throw new ApiError(
        400,
        'INVALID_PHOTO_SIZE',
        'Photos must be between 1 byte and 10 MB.',
      );
    }

    if (
      !SUPPORTED_CONTENT_TYPES.includes(
        input.contentType as (typeof SUPPORTED_CONTENT_TYPES)[number],
      )
    ) {
      throw new ApiError(
        400,
        'INVALID_PHOTO_TYPE',
        'Upload a JPEG, PNG or WebP image.',
      );
    }

    const mediaId = `${createId()}.${extensionOf(input.contentType)}`;
    const uploadId = createId();
    const expiresAt = new Date(Date.now() + UPLOAD_TTL_MS);
    const putUrl = await this.storage.presignPut(
      ownerId,
      mediaId,
      input.contentType,
      UPLOAD_TTL_MS / 1000,
    );

    await this.media.create({
      id: mediaId,
      ownerId,
      status: MediaStatus.Uploading,
      uploadId,
      contentType: input.contentType,
      originalBytes: input.size,
      uploadExpiresAt: expiresAt,
    });

    return {
      mediaId,
      uploadId,
      putUrl,
      method: 'PUT',
      requiredHeaders: { 'Content-Type': input.contentType },
      expiresAt,
      statusUrl: `/v1/media/${mediaId}/status`,
    };
  }

  async complete(
    ownerId: string,
    mediaId: string,
    uploadId: string,
  ): Promise<UploadStatus> {
    let media = await this.required(ownerId, mediaId);

    if (media.uploadId !== uploadId) {
      throw this.uploadNotFound();
    }

    if (media.status !== MediaStatus.Uploading) {
      return this.statusOf(media);
    }

    if (Date.now() > media.uploadExpiresAt.getTime()) {
      throw new ApiError(
        410,
        'UPLOAD_EXPIRED',
        'Upload session expired. Start a new upload.',
      );
    }

    const head = await this.storage.head(ownerId, mediaId);
    if (!head) {
      throw new ApiError(
        409,
        'UPLOAD_NOT_STORED',
        'Upload the photo to storage before completing it.',
      );
    }

    if (
      head.size !== media.originalBytes ||
      head.contentType.toLowerCase() !== media.contentType.toLowerCase()
    ) {
      throw new ApiError(
        409,
        'UPLOAD_OBJECT_MISMATCH',
        'Uploaded photo does not match its session.',
      );
    }

    if (!head.etag) {
      throw new ApiError(
        503,
        'UPLOAD_ETAG_MISSING',
        'Storage did not return an object version. Retry the request.',
      );
    }

    const completed = await this.media.markPending(
      mediaId,
      ownerId,
      uploadId,
      head.etag,
    );

    if (!completed) {
      media = await this.required(ownerId, mediaId);
      if (media.status === MediaStatus.Uploading) {
        throw new ApiError(
          409,
          'UPLOAD_NOT_COMPLETED',
          'Upload could not be completed. Retry the request.',
        );
      }
      return this.statusOf(media);
    }

    await this.dispatch({ mediaId, ownerId });
    return { mediaId, status: MediaStatus.Pending, errorCode: null };
  }

  async status(ownerId: string, mediaId: string): Promise<UploadStatus> {
    const media = await this.required(ownerId, mediaId);
    if (media.status === MediaStatus.Pending) {
      await this.dispatch({ mediaId, ownerId });
    }
    return this.statusOf(media);
  }

  async read(ownerId: string, mediaId: string): Promise<PhotoResponse> {
    if (!MEDIA_ID_PATTERN.test(mediaId)) {
      throw this.photoNotFound();
    }

    const media = await this.required(ownerId, mediaId);

    if (media.status === MediaStatus.Uploading) {
      throw Date.now() > media.uploadExpiresAt.getTime()
        ? new ApiError(
            410,
            'UPLOAD_EXPIRED',
            'Upload session expired. Start a new upload.',
          )
        : this.notReady();
    }

    if (media.status !== MediaStatus.Ready || !media.processedPrefix) {
      throw this.notReady();
    }

    return this.asset(media);
  }

  async optional(
    ownerId: string,
    mediaId: string,
  ): Promise<PhotoResponse | null> {
    try {
      return await this.read(ownerId, mediaId);
    } catch {
      return null;
    }
  }

  async remove(ownerId: string, mediaId: string): Promise<void> {
    const media = await this.media.findOwned(mediaId, ownerId);
    if (!media || media.status === MediaStatus.Deleted) {
      throw this.photoNotFound();
    }

    await this.media.markDeleted(mediaId, ownerId);
    await this.storage.deleteMedia(ownerId, mediaId, media.processedPrefix);
  }

  private async asset(media: MediaUploadDocument): Promise<PhotoResponse> {
    const prefix = media.processedPrefix!;
    const expiresAt = new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000);
    const [url, thumbnailUrl, feedUrl] = await Promise.all([
      this.storage.presignGet(`${prefix}/original`, SIGNED_URL_TTL_SECONDS),
      this.storage.presignGet(
        `${prefix}/thumbnail.jpg`,
        SIGNED_URL_TTL_SECONDS,
      ),
      this.storage.presignGet(`${prefix}/feed.jpg`, SIGNED_URL_TTL_SECONDS),
    ]);

    return {
      id: media.id,
      url,
      expiresAt,
      thumbnailUrl,
      feedUrl,
      processingStatus: media.status,
    };
  }

  private async required(
    ownerId: string,
    mediaId: string,
  ): Promise<MediaUploadDocument> {
    const media = await this.media.findOwned(mediaId, ownerId);
    if (!media || media.status === MediaStatus.Deleted) {
      throw this.uploadNotFound();
    }
    return media;
  }

  private async dispatch(job: {
    mediaId: string;
    ownerId: string;
  }): Promise<void> {
    try {
      await this.queue.publish(job);
    } catch (error) {
      this.logger.warn(
        `Could not enqueue media job ${job.mediaId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private statusOf(media: MediaUploadDocument): UploadStatus {
    const status =
      media.status === MediaStatus.Uploading &&
      Date.now() > media.uploadExpiresAt.getTime()
        ? MediaStatus.Expired
        : media.status;
    return { mediaId: media.id, status, errorCode: media.errorCode ?? null };
  }

  private uploadNotFound(): ApiError {
    return new ApiError(404, 'UPLOAD_NOT_FOUND', 'Upload session not found.');
  }

  private photoNotFound(): ApiError {
    return new ApiError(404, 'PHOTO_NOT_FOUND', 'Photo not found.');
  }

  private notReady(): ApiError {
    return new ApiError(
      409,
      'MEDIA_NOT_READY',
      'Photo processing is not complete.',
    );
  }
}
