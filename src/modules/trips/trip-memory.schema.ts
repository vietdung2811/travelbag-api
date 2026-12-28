import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { MemoryKind } from '../../shared/enums/memory-kind.enum';

export type TripMemoryDocument = Omit<HydratedDocument<TripMemory>, 'id'> & {
  id: string;
};

@Schema({ _id: false })
export class MemoryReaction {
  @Prop({ required: true })
  userId!: string;

  @Prop({ required: true })
  emoji!: string;
}

export const MemoryReactionSchema =
  SchemaFactory.createForClass(MemoryReaction);

@Schema({ collection: 'trip_memories', timestamps: true })
export class TripMemory {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true, index: true })
  authorId!: string;

  @Prop({ required: true })
  authorName!: string;

  @Prop({ type: String, enum: Object.values(MemoryKind), required: true })
  kind!: MemoryKind;

  @Prop({ type: String, default: null })
  stopId!: string | null;

  @Prop({ type: String, default: null })
  stopName!: string | null;

  @Prop({ type: String, default: null })
  stopProviderId!: string | null;

  @Prop({ type: String, default: null })
  stopPlaceId!: string | null;

  @Prop({ type: String, default: null })
  dayDate!: string | null;

  @Prop({ type: String, default: null })
  text!: string | null;

  @Prop({ type: String, default: null })
  collectionId!: string | null;

  @Prop({ type: String, default: null })
  collectionTitle!: string | null;

  @Prop({ type: String, default: null })
  photoId!: string | null;

  @Prop({ type: Number, default: null })
  captureLatitude!: number | null;

  @Prop({ type: Number, default: null })
  captureLongitude!: number | null;

  @Prop({ type: Number, default: null })
  captureAccuracy!: number | null;

  @Prop({ type: Boolean, default: null })
  onSite!: boolean | null;

  @Prop({ type: [MemoryReactionSchema], default: [] })
  reactions!: MemoryReaction[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const TripMemorySchema = SchemaFactory.createForClass(TripMemory);
TripMemorySchema.index({ tripId: 1, id: 1 }, { unique: true });
TripMemorySchema.index({ tripId: 1, createdAt: -1 });
TripMemorySchema.index({ tripId: 1, authorId: 1 });
TripMemorySchema.index({ tripId: 1, collectionId: 1, createdAt: -1 });
