import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PlaceSuggestionCacheDocument =
  HydratedDocument<PlaceSuggestionCache>;

@Schema({ _id: false })
export class CachedSuggestionPlace {
  @Prop({ required: true })
  providerPlaceId!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ type: String, default: null })
  address!: string | null;

  @Prop({ required: true })
  latitude!: number;

  @Prop({ required: true })
  longitude!: number;

  @Prop({ type: [String], default: [] })
  types!: string[];

  @Prop({ type: String, default: null })
  photoResourceName!: string | null;

  @Prop({ type: Number, default: null })
  rating!: number | null;

  @Prop({ type: Number, default: null })
  userRatingCount!: number | null;
}

export const CachedSuggestionPlaceSchema = SchemaFactory.createForClass(
  CachedSuggestionPlace,
);

@Schema({ collection: 'place_suggestion_cache', timestamps: true })
export class PlaceSuggestionCache {
  @Prop({ required: true, unique: true, index: true })
  key!: string;

  @Prop({ type: [CachedSuggestionPlaceSchema], default: [] })
  places!: CachedSuggestionPlace[];

  @Prop({ required: true })
  expiresAt!: Date;
}

export const PlaceSuggestionCacheSchema =
  SchemaFactory.createForClass(PlaceSuggestionCache);
PlaceSuggestionCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
