import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type GooglePlaceCacheDocument = HydratedDocument<GooglePlaceCache>;

@Schema({ _id: false })
export class PlaceViewport {
  @Prop({ required: true })
  southwestLatitude!: number;

  @Prop({ required: true })
  southwestLongitude!: number;

  @Prop({ required: true })
  northeastLatitude!: number;

  @Prop({ required: true })
  northeastLongitude!: number;
}

export const PlaceViewportSchema = SchemaFactory.createForClass(PlaceViewport);

@Schema({ collection: 'google_place_cache', timestamps: true })
export class GooglePlaceCache {
  @Prop({ required: true, unique: true, index: true })
  providerPlaceId!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ type: String, default: null })
  address!: string | null;

  @Prop({ type: Number, default: null })
  latitude!: number | null;

  @Prop({ type: Number, default: null })
  longitude!: number | null;

  @Prop({ type: PlaceViewportSchema, default: null })
  viewport!: PlaceViewport | null;

  @Prop({ type: [String], default: [] })
  types!: string[];

  @Prop({ type: String, default: null })
  photoResourceName!: string | null;

  @Prop({ type: Number, default: null })
  rating!: number | null;

  @Prop({ type: Number, default: null })
  userRatingCount!: number | null;

  @Prop({ type: String, default: null })
  countryCode!: string | null;

  @Prop({ type: String, default: null })
  countryName!: string | null;

  @Prop({ type: String, default: null })
  regionCode!: string | null;

  @Prop({ required: true, default: false })
  isDetailed!: boolean;

  @Prop({ required: true })
  fetchedAt!: Date;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const GooglePlaceCacheSchema =
  SchemaFactory.createForClass(GooglePlaceCache);
GooglePlaceCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
GooglePlaceCacheSchema.index({ countryCode: 1, userRatingCount: -1 });
