import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export enum MediaStatus {
  Uploading = 'uploading',
  Pending = 'pending',
  Processing = 'processing',
  Ready = 'ready',
  Failed = 'failed',
  Expired = 'expired',
  Deleted = 'deleted',
}

export type MediaUploadDocument = Omit<HydratedDocument<MediaUpload>, 'id'> & {
  id: string;
};

@Schema({ collection: 'media_uploads', timestamps: true })
export class MediaUpload {
  @Prop({ required: true, unique: true, index: true })
  id!: string;

  @Prop({ required: true, index: true })
  ownerId!: string;

  @Prop({ type: String, enum: Object.values(MediaStatus), required: true })
  status!: MediaStatus;

  @Prop({ required: true })
  uploadId!: string;

  @Prop({ required: true })
  contentType!: string;

  @Prop({ required: true })
  originalBytes!: number;

  @Prop({ required: true })
  uploadExpiresAt!: Date;

  @Prop({ type: String, default: null })
  sourceETag!: string | null;

  @Prop({ type: String, default: null })
  processedPrefix!: string | null;

  @Prop({ type: String, default: null })
  leaseId!: string | null;

  @Prop({ type: Date, default: null })
  leaseExpiresAt!: Date | null;

  @Prop({ type: Number, default: 0 })
  attempts!: number;

  @Prop({ type: Number, default: null })
  width!: number | null;

  @Prop({ type: Number, default: null })
  height!: number | null;

  @Prop({ type: String, default: null })
  errorCode!: string | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const MediaUploadSchema = SchemaFactory.createForClass(MediaUpload);
MediaUploadSchema.index({ ownerId: 1, createdAt: -1 });
MediaUploadSchema.index({ status: 1, updatedAt: 1 });
