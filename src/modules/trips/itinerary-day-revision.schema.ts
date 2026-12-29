import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';
import { ItineraryPlace, ItineraryPlaceSchema } from './itinerary-day.schema';

export enum ItineraryRevisionAction {
  PlaceAdded = 'place_added',
  PlaceUpdated = 'place_updated',
  PlaceRemoved = 'place_removed',
  PlacesReordered = 'places_reordered',
  DayFinalized = 'day_finalized',
  DayUnfinalized = 'day_unfinalized',
  DayRestored = 'day_restored',
}

export type ItineraryDayRevisionDocument =
  HydratedDocument<ItineraryDayRevision>;

@Schema({
  collection: 'itinerary_day_revisions',
  timestamps: { createdAt: true, updatedAt: false },
})
export class ItineraryDayRevision {
  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  dayId!: string;

  @Prop({ required: true })
  version!: number;

  @Prop({
    type: String,
    enum: Object.values(ItineraryRevisionAction),
    required: true,
  })
  action!: ItineraryRevisionAction;

  @Prop({ type: String, default: null })
  actorId!: string | null;

  @Prop({ required: true })
  actorName!: string;

  @Prop({ required: true })
  summary!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  details!: Record<string, unknown> | null;

  @Prop({ type: [ItineraryPlaceSchema], default: [] })
  snapshotPlaces!: ItineraryPlace[];

  createdAt?: Date;
}

export const ItineraryDayRevisionSchema =
  SchemaFactory.createForClass(ItineraryDayRevision);
ItineraryDayRevisionSchema.index({
  tripId: 1,
  dayId: 1,
  version: -1,
  createdAt: -1,
});
ItineraryDayRevisionSchema.index({ tripId: 1, dayId: 1, version: 1 });
