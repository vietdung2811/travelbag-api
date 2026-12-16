import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlockedAuthorDocument = HydratedDocument<BlockedAuthor>;

@Schema({
  collection: 'blocked_authors',
  timestamps: { createdAt: true, updatedAt: false },
})
export class BlockedAuthor {
  @Prop({ required: true, unique: true })
  pairId!: string;

  @Prop({ required: true, index: true })
  userId!: string;

  @Prop({ required: true })
  authorId!: string;

  createdAt?: Date;
}

export const BlockedAuthorSchema = SchemaFactory.createForClass(BlockedAuthor);

export type SocialReportDocument = HydratedDocument<SocialReport>;

@Schema({
  collection: 'social_reports',
  timestamps: { createdAt: true, updatedAt: false },
})
export class SocialReport {
  @Prop({ required: true, unique: true })
  reportKey!: string;

  @Prop({ required: true, index: true })
  reporterId!: string;

  @Prop({ required: true, index: true })
  postId!: string;

  @Prop({ required: true })
  reason!: string;

  createdAt?: Date;
}

export const SocialReportSchema = SchemaFactory.createForClass(SocialReport);
