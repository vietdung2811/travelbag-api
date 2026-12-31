import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import type { MediaConfig } from '../../config/configuration';
import { MAX_PHOTO_BYTES } from './media.constants';
import type { ImageVariants } from './image-variants';

export type StoredObject = {
  size: number;
  contentType: string;
  etag: string;
};

export class StoredObjectChangedError extends Error {
  constructor() {
    super('The uploaded object changed after completion.');
  }
}

@Injectable()
export class R2Service {
  private readonly logger = new Logger(R2Service.name);
  private readonly config: MediaConfig;
  private readonly allowedCorsOrigins: string[];
  private client: S3Client | null = null;
  private presignClient: S3Client | null = null;
  private bucketReady = false;

  constructor(config: ConfigService) {
    this.config = config.getOrThrow<MediaConfig>('media');
    const rawOrigin = config.get<string | null>('corsOrigin') ?? '';
    const parsed = rawOrigin
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    this.allowedCorsOrigins = parsed.length > 0 ? parsed : ['*'];
  }

  get enabled(): boolean {
    const { endpoint, bucket, accessKeyId, secretAccessKey } = this.config;
    return Boolean(endpoint && bucket && accessKeyId && secretAccessKey);
  }

  uploadKey(ownerId: string, mediaId: string): string {
    return `uploads/${this.ownerHash(ownerId)}/${mediaId}`;
  }

  processedPrefix(ownerId: string, mediaId: string, leaseId: string): string {
    return `photos/${this.ownerHash(ownerId)}/${mediaId}/processed/${leaseId}`;
  }

  async presignPutKey(
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<string> {
    try {
      await this.ensureBucket();
      return await getSignedUrl(
        this.signer(),
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          ContentType: contentType,
        }),
        { expiresIn: expiresInSeconds },
      );
    } catch (error) {
      throw this.storageError(error);
    }
  }

  async presignPut(
    ownerId: string,
    mediaId: string,
    contentType: string,
    expiresInSeconds: number,
  ): Promise<string> {
    return this.presignPutKey(
      this.uploadKey(ownerId, mediaId),
      contentType,
      expiresInSeconds,
    );
  }

  async presignGet(key: string, expiresInSeconds: number): Promise<string> {
    try {
      return await getSignedUrl(
        this.signer(),
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
        { expiresIn: expiresInSeconds },
      );
    } catch (error) {
      throw this.storageError(error);
    }
  }

  async headKey(key: string): Promise<StoredObject | null> {
    try {
      const response = await this.s3().send(
        new HeadObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
        }),
      );
      return {
        size: response.ContentLength ?? 0,
        contentType: response.ContentType ?? '',
        etag: response.ETag ?? '',
      };
    } catch (error) {
      if (this.statusOf(error) === 404) {
        return null;
      }
      throw this.storageError(error);
    }
  }

  async head(ownerId: string, mediaId: string): Promise<StoredObject | null> {
    return this.headKey(this.uploadKey(ownerId, mediaId));
  }

  async download(
    ownerId: string,
    mediaId: string,
    etag: string | null,
  ): Promise<Buffer> {
    try {
      const response = await this.s3().send(
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: this.uploadKey(ownerId, mediaId),
          ...(etag ? { IfMatch: etag } : {}),
        }),
      );
      const bytes = await response.Body?.transformToByteArray();
      if (!bytes || bytes.byteLength === 0) {
        throw new StoredObjectChangedError();
      }
      if (bytes.byteLength > MAX_PHOTO_BYTES) {
        throw new StoredObjectChangedError();
      }
      return Buffer.from(bytes);
    } catch (error) {
      if (error instanceof StoredObjectChangedError) {
        throw error;
      }
      if (this.statusOf(error) === 412) {
        throw new StoredObjectChangedError();
      }
      if (this.statusOf(error) === 404) {
        throw new StoredObjectChangedError();
      }
      throw this.storageError(error);
    }
  }

  async writeProcessed(
    ownerId: string,
    mediaId: string,
    leaseId: string,
    contentType: string,
    original: Buffer,
    variants: ImageVariants,
  ): Promise<string> {
    const prefix = this.processedPrefix(ownerId, mediaId, leaseId);
    await this.put(`${prefix}/original`, contentType, original);
    await this.put(`${prefix}/thumbnail.jpg`, 'image/jpeg', variants.thumbnail);
    await this.put(`${prefix}/feed.jpg`, 'image/jpeg', variants.feed);
    return prefix;
  }

  async getCachedObject(
    key: string,
  ): Promise<{ bytes: Buffer; contentType: string } | null> {
    if (!this.enabled) {
      return null;
    }
    try {
      const response = await this.s3().send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      const bytes = await response.Body?.transformToByteArray();
      if (!bytes || bytes.byteLength === 0) {
        return null;
      }
      return {
        bytes: Buffer.from(bytes),
        contentType: response.ContentType ?? 'image/jpeg',
      };
    } catch (error) {
      if (this.statusOf(error) === 404) {
        return null;
      }
      this.logger.warn(
        `Could not read cached object ${key}: ${this.messageOf(error)}`,
      );
      return null;
    }
  }

  async putCachedObject(
    key: string,
    contentType: string,
    bytes: Buffer,
  ): Promise<void> {
    if (!this.enabled) {
      return;
    }
    try {
      await this.ensureBucket();
      await this.put(key, contentType, bytes);
    } catch (error) {
      this.logger.warn(
        `Could not store cached object ${key}: ${this.messageOf(error)}`,
      );
    }
  }

  async putObjectKey(
    key: string,
    contentType: string,
    bytes: Buffer,
  ): Promise<void> {
    await this.ensureBucket();
    await this.put(key, contentType, bytes);
  }

  async getObjectKey(
    key: string,
  ): Promise<{ bytes: Buffer; contentType: string } | null> {
    try {
      const response = await this.s3().send(
        new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
      const bytes = await response.Body?.transformToByteArray();
      if (!bytes || bytes.byteLength === 0) {
        return null;
      }
      return {
        bytes: Buffer.from(bytes),
        contentType: response.ContentType ?? 'application/octet-stream',
      };
    } catch (error) {
      if (this.statusOf(error) === 404) {
        return null;
      }
      throw this.storageError(error);
    }
  }

  async deleteObjectKey(key: string): Promise<void> {
    if (!this.enabled) {
      return;
    }
    await this.deleteKey(key);
  }

  async deleteMedia(
    ownerId: string,
    mediaId: string,
    processedPrefix: string | null = null,
  ): Promise<void> {
    const keys = [this.uploadKey(ownerId, mediaId)];
    if (processedPrefix) {
      keys.push(
        `${processedPrefix}/original`,
        `${processedPrefix}/thumbnail.jpg`,
        `${processedPrefix}/feed.jpg`,
      );
    }
    for (const key of keys) {
      await this.deleteKey(key);
    }
  }

  private async put(
    key: string,
    contentType: string,
    bytes: Buffer,
  ): Promise<void> {
    try {
      await this.s3().send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          ContentType: contentType,
          Body: bytes,
        }),
      );
    } catch (error) {
      throw this.storageError(error);
    }
  }

  private async deleteKey(key: string): Promise<void> {
    try {
      await this.s3().send(
        new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }),
      );
    } catch (error) {
      this.logger.warn(`Could not delete ${key}: ${this.messageOf(error)}`);
    }
  }

  private s3(): S3Client {
    if (!this.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Photo storage is not configured yet.',
      );
    }
    this.client ??= this.buildClient(this.config.endpoint);
    return this.client;
  }

  private signer(): S3Client {
    if (!this.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Photo storage is not configured yet.',
      );
    }
    const target = this.config.publicEndpoint || this.config.endpoint;
    if (target === this.config.endpoint) {
      return this.s3();
    }
    this.presignClient ??= this.buildClient(target);
    return this.presignClient;
  }

  private buildClient(endpoint: string): S3Client {
    return new S3Client({
      region: this.config.region || 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: this.config.accessKeyId,
        secretAccessKey: this.config.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      maxAttempts: 2,
    });
  }

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) {
      return;
    }
    try {
      await this.s3().send(
        new HeadBucketCommand({ Bucket: this.config.bucket }),
      );
      await this.ensureCors();
      this.bucketReady = true;
    } catch (error) {
      const status = this.statusOf(error);
      if (status !== 404 && status !== 400) {
        return;
      }
      try {
        await this.s3().send(
          new CreateBucketCommand({ Bucket: this.config.bucket }),
        );
        await this.ensureCors();
        this.bucketReady = true;
      } catch (createError) {
        const createStatus = this.statusOf(createError);
        if (createStatus === 409) {
          await this.ensureCors();
          this.bucketReady = true;
          return;
        }
        this.logger.warn(
          `Could not auto-create bucket ${this.config.bucket}: ${this.messageOf(createError)}`,
        );
      }
    }
  }

  private async ensureCors(): Promise<void> {
    try {
      await this.s3().send(
        new PutBucketCorsCommand({
          Bucket: this.config.bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: this.allowedCorsOrigins,
                AllowedMethods: ['GET', 'PUT', 'HEAD'],
                AllowedHeaders: ['*'],
                ExposeHeaders: ['ETag'],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Could not configure CORS on bucket ${this.config.bucket}: ${this.messageOf(error)}`,
      );
    }
  }

  private ownerHash(ownerId: string): string {
    return createHash('sha256').update(ownerId).digest('hex');
  }

  private storageError(error: unknown): ApiError {
    this.logger.warn(`R2 request failed: ${this.messageOf(error)}`);
    return new ApiError(
      503,
      'STORAGE_UNAVAILABLE',
      'Photo storage is unavailable. Please try again later.',
    );
  }

  private statusOf(error: unknown): number | null {
    const metadata = (error as { $metadata?: { httpStatusCode?: number } })
      .$metadata;
    return metadata?.httpStatusCode ?? null;
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
