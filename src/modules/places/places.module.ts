import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaModule } from '../media/media.module';
import {
  ExternalQuotaUsage,
  ExternalQuotaUsageSchema,
} from './external-quota-usage.schema';
import {
  GooglePlaceCache,
  GooglePlaceCacheSchema,
} from './google-place-cache.schema';
import { GooglePlacesClient } from './google-places.client';
import { GoogleQuotaService } from './google-quota.service';
import { PlaceActivitiesController } from './place-activities.controller';
import {
  PlaceAutocompleteCache,
  PlaceAutocompleteCacheSchema,
} from './place-autocomplete-cache.schema';
import {
  PlaceSuggestionCache,
  PlaceSuggestionCacheSchema,
} from './place-suggestion-cache.schema';
import { PlacesController } from './places.controller';
import { PlacesRepository } from './places.repository';
import { PlacesService } from './places.service';

@Module({
  imports: [
    MediaModule,
    MongooseModule.forFeature([
      { name: GooglePlaceCache.name, schema: GooglePlaceCacheSchema },
      { name: PlaceSuggestionCache.name, schema: PlaceSuggestionCacheSchema },
      {
        name: PlaceAutocompleteCache.name,
        schema: PlaceAutocompleteCacheSchema,
      },
      { name: ExternalQuotaUsage.name, schema: ExternalQuotaUsageSchema },
    ]),
  ],
  controllers: [PlacesController, PlaceActivitiesController],
  providers: [
    GooglePlacesClient,
    GoogleQuotaService,
    PlacesRepository,
    PlacesService,
  ],
  exports: [PlacesService, PlacesRepository],
})
export class PlacesModule {}
