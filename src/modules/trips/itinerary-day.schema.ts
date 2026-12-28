import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { PlaceActivity } from '../../shared/enums/place-activity.enum';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';

export type ItineraryDayDocument = HydratedDocument<ItineraryDay>;

@Schema({ _id: false })
export class ItineraryPlace {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true })
  dayId!: string;

  @Prop({ required: true, default: 0 })
  position!: number;

  @Prop({ type: String, default: null })
  name!: string | null;

  @Prop({ type: String, default: null })
  note!: string | null;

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

  @Prop({ type: String, default: null })
  address!: string | null;

  @Prop({ type: Number, default: null })
  latitude!: number | null;

  @Prop({ type: Number, default: null })
  longitude!: number | null;

  @Prop({ type: String, default: null })
  photo!: string | null;

  @Prop({ type: String, default: null })
  startTime!: string | null;

  @Prop({ type: String, default: null })
  endTime!: string | null;

  @Prop({
    type: String,
    enum: [...Object.values(PlaceActivity), null],
    default: null,
  })
  activity!: PlaceActivity | null;

  @Prop({ type: Date, default: Date.now })
  createdAt!: Date;

  @Prop({ type: Date, default: Date.now })
  updatedAt!: Date;
}

export const ItineraryPlaceSchema =
  SchemaFactory.createForClass(ItineraryPlace);

@Schema({ timestamps: true, collection: 'itinerary_days' })
export class ItineraryDay {
  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  dayId!: string;

  @Prop({ required: true })
  dayNumber!: number;

  @Prop({ required: true })
  date!: string;

  @Prop({ required: true, default: 1 })
  version!: number;

  @Prop({ type: Boolean, default: false })
  isFinalized!: boolean;

  @Prop({ type: Date, default: null })
  finalizedAt!: Date | null;

  @Prop({ type: String, default: null })
  finalizedBy!: string | null;

  @Prop({ type: String, default: null })
  finalizedByName!: string | null;

  @Prop({ type: [ItineraryPlaceSchema], default: [] })
  places!: ItineraryPlace[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const ItineraryDaySchema = SchemaFactory.createForClass(ItineraryDay);
ItineraryDaySchema.index({ tripId: 1, dayId: 1 }, { unique: true });
ItineraryDaySchema.index({ tripId: 1, dayNumber: 1 });
