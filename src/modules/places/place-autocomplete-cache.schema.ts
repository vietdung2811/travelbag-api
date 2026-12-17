import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PlaceAutocompleteCacheDocument =
  HydratedDocument<PlaceAutocompleteCache>;

@Schema({ timestamps: true, collection: 'place_autocomplete_cache' })
export class PlaceAutocompleteCache {
  @Prop({ required: true, unique: true, index: true })
  key!: string;

  @Prop({ type: [Object], default: [] })
  suggestions!: Record<string, unknown>[];

  @Prop({ required: true })
  expiresAt!: Date;
}

export const PlaceAutocompleteCacheSchema = SchemaFactory.createForClass(
  PlaceAutocompleteCache,
);
PlaceAutocompleteCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
