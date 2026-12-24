import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MediaStatus, MediaUpload, MediaUploadDocument } from './media.schema';

export type NewMediaUpload = {
  id: string;
  ownerId: string;
  status: MediaStatus;
  uploadId: string;
  contentType: string;
  originalBytes: number;
  uploadExpiresAt: Date;
};

@Injectable()
export class MediaRepository {
  constructor(
    @InjectModel(MediaUpload.name)
    private readonly model: Model<MediaUploadDocument>,
  ) {}

  async create(input: NewMediaUpload): Promise<MediaUploadDocument> {
    return this.model.create(input);
  }

  async findById(id: string): Promise<MediaUploadDocument | null> {
    return this.model.findOne({ id }).exec();
  }

  async findOwned(
    id: string,
    ownerId: string,
  ): Promise<MediaUploadDocument | null> {
    return this.model.findOne({ id, ownerId }).exec();
  }

  async markPending(
    id: string,
    ownerId: string,
    uploadId: string,
    sourceETag: string,
  ): Promise<boolean> {
    const result = await this.model
      .updateOne(
        { id, ownerId, uploadId, status: MediaStatus.Uploading },
        {
          $set: {
            status: MediaStatus.Pending,
            sourceETag,
            uploadExpiresAt: new Date(0),
          },
        },
      )
      .exec();
    return result.modifiedCount === 1;
  }

  async claim(
    id: string,
    ownerId: string,
    leaseId: string,
    leaseExpiresAt: Date,
    now: Date,
  ): Promise<MediaUploadDocument | null> {
    return this.model
      .findOneAndUpdate(
        {
          id,
          ownerId,
          status: { $in: [MediaStatus.Pending, MediaStatus.Processing] },
          $or: [
            { leaseExpiresAt: null },
            { leaseExpiresAt: { $lte: now } },
            { leaseId: null },
          ],
        },
        {
          $set: {
            status: MediaStatus.Processing,
            leaseId,
            leaseExpiresAt,
            errorCode: null,
          },
          $inc: { attempts: 1 },
        },
        { new: true },
      )
      .exec();
  }

  async markReady(
    id: string,
    leaseId: string,
    values: { width: number; height: number; processedPrefix: string },
  ): Promise<void> {
    await this.model
      .updateOne(
        { id, leaseId },
        {
          $set: {
            status: MediaStatus.Ready,
            leaseId: null,
            leaseExpiresAt: null,
            width: values.width,
            height: values.height,
            processedPrefix: values.processedPrefix,
            errorCode: null,
          },
        },
      )
      .exec();
  }

  async markFailed(
    id: string,
    leaseId: string | null,
    errorCode: string,
  ): Promise<void> {
    await this.model
      .updateOne(
        { id, ...(leaseId === null ? {} : { leaseId }) },
        {
          $set: {
            status: MediaStatus.Failed,
            leaseId: null,
            leaseExpiresAt: null,
            errorCode,
          },
        },
      )
      .exec();
  }

  async release(id: string, leaseId: string): Promise<void> {
    await this.model
      .updateOne(
        { id, leaseId },
        {
          $set: {
            status: MediaStatus.Pending,
            leaseId: null,
            leaseExpiresAt: null,
          },
        },
      )
      .exec();
  }

  async markDeleted(id: string, ownerId: string): Promise<void> {
    await this.model
      .updateOne(
        { id, ownerId },
        { $set: { status: MediaStatus.Deleted, leaseId: null } },
      )
      .exec();
  }

  async findStuckJobs(
    pendingOlderThan: Date,
    now: Date,
    limit = 100,
  ): Promise<Array<{ id: string; ownerId: string }>> {
    const docs = await this.model
      .find(
        {
          $or: [
            {
              status: MediaStatus.Pending,
              updatedAt: { $lte: pendingOlderThan },
            },
            {
              status: MediaStatus.Processing,
              leaseExpiresAt: { $lte: now },
            },
          ],
        },
        { id: 1, ownerId: 1, _id: 0 },
      )
      .limit(limit)
      .lean<Array<{ id: string; ownerId: string }>>()
      .exec();
    return docs;
  }
}
