import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';

@Schema({ _id: false })
export class SocialStop {
  @Prop({ required: true })
  name!: string;

  @Prop({
    type: String,
    enum: Object.values(PlaceProvider),
    default: PlaceProvider.Manual,
  })
  provider!: PlaceProvider;

  @Prop({ type: String, default: null })
  providerPlaceId!: string | null;

  @Prop({ type: String, default: null })
  placeId!: string | null;
}

const SocialStopSchema = SchemaFactory.createForClass(SocialStop);

@Schema({ _id: false })
export class SocialDay {
  @Prop({ required: true })
  dayNumber!: number;

  @Prop({ type: [SocialStopSchema], default: [] })
  stops!: SocialStop[];
}

const SocialDaySchema = SchemaFactory.createForClass(SocialDay);

@Schema({ _id: false })
export class SocialPhotoMetadata {
  @Prop({ required: true })
  index!: number;

  @Prop({ required: true })
  authorName!: string;

  @Prop({ type: String, default: null })
  caption!: string | null;

  @Prop({ type: Date, required: true })
  sharedAt!: Date;

  @Prop({ type: String, default: null })
  stopId!: string | null;

  @Prop({ type: String, default: null })
  stopName!: string | null;

  @Prop({ type: Number, default: null })
  dayNumber!: number | null;

  @Prop({ type: Number, default: null })
  stopPosition!: number | null;

  @Prop({ type: String, default: null })
  providerPlaceId!: string | null;

  @Prop({ type: String, default: null })
  placeId!: string | null;
}

const SocialPhotoMetadataSchema =
  SchemaFactory.createForClass(SocialPhotoMetadata);

@Schema({ _id: false })
export class SocialComment {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true })
  authorId!: string;

  @Prop({ required: true })
  authorName!: string;

  @Prop({ required: true })
  text!: string;

  @Prop({ type: Date, required: true })
  createdAt!: Date;
}

const SocialCommentSchema = SchemaFactory.createForClass(SocialComment);

export type SocialPostDocument = HydratedDocument<SocialPost>;

@Schema({ collection: 'social_posts', timestamps: true })
export class SocialPost {
  @Prop({ required: true, unique: true })
  id!: string;

  @Prop({
    type: String,
    required: true,
    default: () => new Types.ObjectId().toHexString(),
  })
  order!: string;

  @Prop({ required: true })
  authorId!: string;

  @Prop({ required: true })
  authorName!: string;

  @Prop({ required: true })
  sourceTripId!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  caption!: string;

  @Prop({ type: Number, default: null })
  memberCount!: number | null;

  @Prop({ type: Boolean, default: true })
  published!: boolean;

  @Prop({ type: Number, default: 1 })
  version!: number;

  @Prop({ type: [SocialDaySchema], default: [] })
  days!: SocialDay[];

  @Prop({ type: [String], default: [] })
  photoIds!: string[];

  @Prop({ type: [String], default: [] })
  photoAuthorIds!: string[];

  @Prop({ type: [SocialPhotoMetadataSchema], default: [] })
  photos!: SocialPhotoMetadata[];

  @Prop({ type: [String], default: [] })
  selectedMemoryIds!: string[];

  @Prop({ type: [String], default: [] })
  likedBy!: string[];

  @Prop({ type: [String], default: [] })
  savedBy!: string[];

  @Prop({ type: [SocialCommentSchema], default: [] })
  comments!: SocialComment[];

  @Prop({ type: [String], default: [] })
  deletedCommentIds!: string[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const SocialPostSchema = SchemaFactory.createForClass(SocialPost);
SocialPostSchema.index({ published: 1, order: -1 });
SocialPostSchema.index({ authorId: 1, published: 1, order: -1 });
SocialPostSchema.index({ savedBy: 1, published: 1, order: -1 });
