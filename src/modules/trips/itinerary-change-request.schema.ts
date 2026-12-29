import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export enum ChangeRequestAction {
  PlaceAdded = 'place_added',
  PlaceUpdated = 'place_updated',
  PlaceRemoved = 'place_removed',
  PlacesReordered = 'places_reordered',
}

export enum ChangeRequestStatus {
  Pending = 'pending',
  Approved = 'approved',
  Rejected = 'rejected',
  Cancelled = 'cancelled',
}

export type ChangeRequestVoteValue = 'up' | 'down';

export type ItineraryChangeRequestDocument = Omit<
  HydratedDocument<ItineraryChangeRequest>,
  'id'
> & { id: string };

@Schema({ _id: false })
export class ChangeRequestVote {
  @Prop({ required: true })
  userId!: string;

  @Prop({ required: true })
  userName!: string;

  @Prop({ type: String, enum: ['up', 'down'], required: true })
  value!: ChangeRequestVoteValue;

  @Prop({ type: Date, default: Date.now })
  votedAt!: Date;
}

export const ChangeRequestVoteSchema =
  SchemaFactory.createForClass(ChangeRequestVote);

@Schema({ collection: 'itinerary_change_requests', timestamps: true })
export class ItineraryChangeRequest {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  dayId!: string;

  @Prop({ required: true })
  dayNumber!: number;

  @Prop({ required: true })
  proposerId!: string;

  @Prop({ required: true })
  proposerName!: string;

  @Prop({
    type: String,
    enum: Object.values(ChangeRequestAction),
    required: true,
  })
  action!: ChangeRequestAction;

  @Prop({ required: true })
  summary!: string;

  @Prop({ type: String, default: null })
  reason!: string | null;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  payload!: Record<string, unknown>;

  @Prop({ required: true })
  baseVersion!: number;

  @Prop({
    type: String,
    enum: Object.values(ChangeRequestStatus),
    default: ChangeRequestStatus.Pending,
  })
  status!: ChangeRequestStatus;

  @Prop({ type: [ChangeRequestVoteSchema], default: [] })
  votes!: ChangeRequestVote[];

  @Prop({ type: String, default: null })
  reviewedBy!: string | null;

  @Prop({ type: String, default: null })
  reviewedByName!: string | null;

  @Prop({ type: String, default: null })
  reviewNote!: string | null;

  @Prop({ type: Date, default: null })
  reviewedAt!: Date | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ItineraryChangeRequestSchema = SchemaFactory.createForClass(
  ItineraryChangeRequest,
);
ItineraryChangeRequestSchema.index({ tripId: 1, id: 1 }, { unique: true });
ItineraryChangeRequestSchema.index({
  tripId: 1,
  dayId: 1,
  status: 1,
  createdAt: -1,
});
