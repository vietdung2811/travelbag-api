import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  GooglePlaceCache,
  GooglePlaceCacheSchema,
} from './google-place-cache.schema';
import { GooglePlacesClient } from './google-places.client';
import { PlaceActivitiesController } from './place-activities.controller';
import {
  PlaceSuggestionCache,
  PlaceSuggestionCacheSchema,
} from './place-suggestion-cache.schema';
import { PlacesController } from './places.controller';
import { PlacesRepository } from './places.repository';
import { PlacesService } from './places.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GooglePlaceCache.name, schema: GooglePlaceCacheSchema },
      { name: PlaceSuggestionCache.name, schema: PlaceSuggestionCacheSchema },
    ]),
  ],
  controllers: [PlacesController, PlaceActivitiesController],
  providers: [GooglePlacesClient, PlacesRepository, PlacesService],
  exports: [PlacesService, PlacesRepository],
})
export class PlacesModule {}
