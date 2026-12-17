import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  GooglePlaceCache,
  GooglePlaceCacheDocument,
  PlaceViewport,
} from './google-place-cache.schema';
import {
  PlaceAutocompleteCache,
  PlaceAutocompleteCacheDocument,
} from './place-autocomplete-cache.schema';
import {
  CachedSuggestionPlace,
  PlaceSuggestionCache,
  PlaceSuggestionCacheDocument,
} from './place-suggestion-cache.schema';

export type PlaceCacheEntry = {
  providerPlaceId: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  viewport: PlaceViewport | null;
  types: string[];
  photoResourceName: string | null;
  rating: number | null;
  userRatingCount: number | null;
  countryCode: string | null;
  countryName: string | null;
  regionCode: string | null;
  isDetailed: boolean;
  fetchedAt: Date;
  expiresAt: Date;
};

@Injectable()
export class PlacesRepository {
  constructor(
    @InjectModel(GooglePlaceCache.name)
    private readonly placeCache: Model<GooglePlaceCacheDocument>,
    @InjectModel(PlaceSuggestionCache.name)
    private readonly suggestionCache: Model<PlaceSuggestionCacheDocument>,
    @InjectModel(PlaceAutocompleteCache.name)
    private readonly autocompleteCache: Model<PlaceAutocompleteCacheDocument>,
  ) {}

  findValidPlace(
    providerPlaceId: string,
    now = new Date(),
  ): Promise<GooglePlaceCacheDocument | null> {
    return this.placeCache
      .findOne({ providerPlaceId, expiresAt: { $gt: now } })
      .exec();
  }

  findValidPlaces(
    providerPlaceIds: string[],
    now = new Date(),
  ): Promise<GooglePlaceCacheDocument[]> {
    if (providerPlaceIds.length === 0) {
      return Promise.resolve([]);
    }
    return this.placeCache
      .find({
        providerPlaceId: { $in: providerPlaceIds },
        expiresAt: { $gt: now },
      })
      .exec();
  }

  async upsertDetailedPlace(entry: PlaceCacheEntry): Promise<void> {
    await this.placeCache
      .findOneAndUpdate(
        {
          providerPlaceId: entry.providerPlaceId,
          $or: [
            { fetchedAt: { $exists: false } },
            { fetchedAt: { $lte: entry.fetchedAt } },
          ],
        },
        { $set: entry },
        { upsert: true, new: true },
      )
      .exec()
      .catch(() => null);
  }

  async upsertBasicPlace(
    entry: PlaceCacheEntry,
    now = new Date(),
  ): Promise<void> {
    const existing = await this.findValidPlace(entry.providerPlaceId, now);
    if (existing?.isDetailed) {
      return;
    }
    await this.placeCache
      .findOneAndUpdate(
        { providerPlaceId: entry.providerPlaceId },
        { $set: entry },
        { upsert: true, new: true },
      )
      .exec();
  }

  findTrending(
    limit: number,
    countryCode?: string,
    now = new Date(),
  ): Promise<GooglePlaceCacheDocument[]> {
    const filter: Record<string, unknown> = {
      expiresAt: { $gt: now },
      latitude: { $ne: null },
      longitude: { $ne: null },
    };
    if (countryCode) {
      filter.countryCode = countryCode.toUpperCase();
    }
    return this.placeCache
      .find(filter)
      .sort({ userRatingCount: -1, rating: -1, fetchedAt: -1 })
      .limit(limit)
      .exec();
  }

  findSuggestionCache(
    key: string,
    now = new Date(),
  ): Promise<PlaceSuggestionCacheDocument | null> {
    return this.suggestionCache
      .findOne({ key, expiresAt: { $gt: now } })
      .exec();
  }

  async saveSuggestionCache(
    key: string,
    places: CachedSuggestionPlace[],
    expiresAt: Date,
  ): Promise<void> {
    await this.suggestionCache
      .findOneAndUpdate(
        { key },
        { $set: { key, places, expiresAt } },
        { upsert: true, new: true },
      )
      .exec();
  }

  findAutocompleteCache(
    key: string,
    now = new Date(),
  ): Promise<PlaceAutocompleteCacheDocument | null> {
    return this.autocompleteCache
      .findOne({ key, expiresAt: { $gt: now } })
      .exec();
  }

  async saveAutocompleteCache(
    key: string,
    suggestions: Record<string, unknown>[],
    expiresAt: Date,
  ): Promise<void> {
    await this.autocompleteCache
      .findOneAndUpdate(
        { key },
        { $set: { key, suggestions, expiresAt } },
        { upsert: true, new: true },
      )
      .exec();
  }
}
