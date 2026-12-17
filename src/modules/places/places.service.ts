import { Injectable, Optional } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { MetricsService } from '../health/metrics.service';
import { R2Service } from '../media/r2.service';
import { ItineraryDay, ItineraryPlace } from '../trips/itinerary-day.schema';
import { Trip } from '../trips/trip.schema';
import {
  AreaAutocompleteDto,
  AreaAutocompleteResponseDto,
  HometownDetailsResponseDto,
  NearbyPlaceItemDto,
  NearbyPlacesDto,
  NearbyPlacesResponseDto,
  PlaceAutocompleteDto,
  PlaceAutocompleteResponseDto,
  PlaceDetailsDto,
  PlaceDetailsResponseDto,
  TripPlaceSuggestionsQueryDto,
} from './dto/places.dto';
import { GooglePlaceCacheDocument } from './google-place-cache.schema';
import {
  GooglePlacePhotoData,
  GooglePlacesClient,
} from './google-places.client';
import { GoogleQuotaService } from './google-quota.service';
import { CachedSuggestionPlace } from './place-suggestion-cache.schema';
import {
  AREA_AUTOCOMPLETE_TYPES,
  AUTOCOMPLETE_CACHE_TTL_MS,
  AreaType,
  DEFAULT_SUGGESTION_LIMIT,
  DEFAULT_SUGGESTION_RADIUS_KM,
  HOMETOWN_AUTOCOMPLETE_TYPES,
  HometownType,
  MAX_ANCHOR_STOPS,
  MAX_HOMETOWN_TEXT_LENGTH,
  MAX_SUGGESTION_LIMIT,
  MAX_SUGGESTION_RADIUS_KM,
  MIN_SUGGESTION_RADIUS_KM,
  NEARBY_MAX_RESULTS,
  NEARBY_RADIUS_METERS,
  NEARBY_SUGGESTION_TYPES,
  PLACE_ACTIVITIES_CATALOG,
  PLACE_ACTIVITIES_VERSION,
  PLACE_CACHE_TTL_MS,
  SUGGESTION_CACHE_TTL_MS,
} from './places.constants';
import { PlacesRepository } from './places.repository';

export type TrendingPlaceItem = {
  providerPlaceId: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  photo: string | null;
  rating: number | null;
  userRatingCount: number | null;
  countryCode: string | null;
  countryName: string | null;
};

export type PlaceSuggestionItem = {
  provider: 'google';
  providerPlaceId: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  photo: string | null;
  rating: number | null;
  userRatingCount: number | null;
  distanceMeters: number | null;
  reasons: string[];
};

const toRadians = (value: number): number => (value * Math.PI) / 180;

const distanceMeters = (
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number => {
  const deltaLat = toRadians(lat2 - lat1);
  const deltaLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(deltaLng / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(a)));
};

const round100m = (value: number): string =>
  (Math.round(value * 1000) / 1000).toFixed(3);

const validCoordinates = (latitude: number, longitude: number): boolean =>
  Number.isFinite(latitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  Number.isFinite(longitude) &&
  longitude >= -180 &&
  longitude <= 180;

const classifyAreaType = (types: string[]): AreaType => {
  if (
    types.includes('locality') ||
    types.includes('postal_town') ||
    types.includes('administrative_area_level_2')
  ) {
    return 'city';
  }
  if (types.includes('administrative_area_level_1')) {
    return 'province';
  }
  if (types.includes('country')) {
    return 'country';
  }
  return 'region';
};

const isHometownType = (type: AreaType): type is HometownType =>
  type === 'city' || type === 'province' || type === 'country';

const photoUrlOf = (
  providerPlaceId: string,
  photoResourceName: string | null,
): string | null =>
  photoResourceName
    ? `/v1/places/${encodeURIComponent(providerPlaceId)}/photo`
    : null;

const parseAnchorIds = (raw: string | string[] | undefined): string[] => {
  if (!raw) {
    return [];
  }
  const list = Array.isArray(raw) ? raw : [raw];
  return [
    ...new Set(
      list
        .flatMap((entry) => entry.split(','))
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ),
  ];
};

const photoCacheKeyOf = (providerPlaceId: string): string =>
  `place-photos/${createHash('sha256').update(providerPlaceId).digest('hex')}`;

const autocompleteCacheKeyOf = (
  kind: 'place' | 'area' | 'hometown',
  input: string,
  regionCode: string,
  locationBias?: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
  },
): string => {
  const normalized = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const biasKey = locationBias
    ? `${round100m(locationBias.latitude)}:${round100m(locationBias.longitude)}:${Math.round(locationBias.radiusMeters / 500) * 500}`
    : 'none';
  return createHash('sha256')
    .update(`${kind}:${regionCode}:${normalized}:${biasKey}`)
    .digest('hex');
};

@Injectable()
export class PlacesService {
  constructor(
    private readonly client: GooglePlacesClient,
    private readonly repository: PlacesRepository,
    @Optional() private readonly quota?: GoogleQuotaService,
    @Optional() private readonly r2?: R2Service,
    @Optional() private readonly metrics?: MetricsService,
  ) {}

  async autocomplete(
    input: PlaceAutocompleteDto,
  ): Promise<PlaceAutocompleteResponseDto> {
    const cacheKey = autocompleteCacheKeyOf(
      'place',
      input.input,
      this.client.regionCode,
      input.locationBias,
    );
    const cached = await this.repository.findAutocompleteCache?.(cacheKey);
    if (cached) {
      this.metrics?.recordPlacesCache('autocomplete', 'hit');
      return {
        suggestions:
          cached.suggestions as unknown as PlaceAutocompleteResponseDto['suggestions'],
        provider: 'google',
        requiresGoogleAttribution: true,
      };
    }

    this.metrics?.recordPlacesCache('autocomplete', 'miss');
    await this.quota?.consume('autocomplete');

    const predictions = await this.client.autocomplete({
      input: input.input,
      sessionToken: input.sessionToken,
      locationBias: input.locationBias,
    });

    const suggestions = predictions.map((prediction) => ({
      providerPlaceId: prediction.placeId,
      text: prediction.text,
      mainText: prediction.mainText,
      secondaryText: prediction.secondaryText,
    }));

    await this.repository.saveAutocompleteCache?.(
      cacheKey,
      suggestions,
      new Date(Date.now() + AUTOCOMPLETE_CACHE_TTL_MS),
    );

    return {
      suggestions,
      provider: 'google',
      requiresGoogleAttribution: true,
    };
  }

  async areaAutocomplete(
    input: AreaAutocompleteDto,
  ): Promise<AreaAutocompleteResponseDto> {
    const isHometown = input.scope === 'hometown';
    const cacheKey = autocompleteCacheKeyOf(
      isHometown ? 'hometown' : 'area',
      input.input,
      this.client.regionCode,
      input.locationBias,
    );
    const cached = await this.repository.findAutocompleteCache?.(cacheKey);
    if (cached) {
      this.metrics?.recordPlacesCache('area-autocomplete', 'hit');
      return {
        suggestions:
          cached.suggestions as unknown as AreaAutocompleteResponseDto['suggestions'],
        provider: 'google',
        requiresGoogleAttribution: true,
      };
    }

    this.metrics?.recordPlacesCache('area-autocomplete', 'miss');
    await this.quota?.consume('autocomplete');

    const predictions = await this.client.autocomplete({
      input: input.input,
      sessionToken: input.sessionToken,
      locationBias: input.locationBias,
      includedPrimaryTypes: isHometown
        ? HOMETOWN_AUTOCOMPLETE_TYPES
        : AREA_AUTOCOMPLETE_TYPES,
    });

    const suggestions = predictions
      .map((prediction) => ({
        providerPlaceId: prediction.placeId,
        text: prediction.text,
        mainText: prediction.mainText,
        secondaryText: prediction.secondaryText,
        type: classifyAreaType(prediction.types),
      }))
      .filter((item) => !isHometown || isHometownType(item.type));

    await this.repository.saveAutocompleteCache?.(
      cacheKey,
      suggestions,
      new Date(Date.now() + AUTOCOMPLETE_CACHE_TTL_MS),
    );

    return {
      suggestions,
      provider: 'google',
      requiresGoogleAttribution: true,
    };
  }

  async details(input: PlaceDetailsDto): Promise<PlaceDetailsResponseDto> {
    const cached = await this.repository.findValidPlace(input.providerPlaceId);
    if (cached?.isDetailed) {
      this.metrics?.recordPlacesCache('details', 'hit');
      return this.toDetailsResponse(cached);
    }

    this.metrics?.recordPlacesCache('details', 'miss');
    await this.quota?.consume('details');

    const fetched = await this.client.getDetails(
      input.providerPlaceId,
      input.sessionToken,
    );
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PLACE_CACHE_TTL_MS);

    await this.repository.upsertDetailedPlace({
      ...fetched,
      regionCode: this.client.regionCode,
      isDetailed: true,
      fetchedAt: now,
      expiresAt,
    });

    return {
      provider: 'google',
      providerPlaceId: fetched.providerPlaceId,
      name: fetched.name,
      address: fetched.address,
      latitude: fetched.latitude,
      longitude: fetched.longitude,
      photo: photoUrlOf(fetched.providerPlaceId, fetched.photoResourceName),
      cacheExpiresAt: expiresAt,
      viewport: fetched.viewport,
      rating: fetched.rating,
      userRatingCount: fetched.userRatingCount,
      countryCode: fetched.countryCode,
      countryName: fetched.countryName,
      requiresGoogleAttribution: true,
    };
  }

  async hometownDetails(
    input: PlaceDetailsDto,
  ): Promise<HometownDetailsResponseDto> {
    await this.quota?.consume('details');
    const fetched = await this.client.getHometownDetails(
      input.providerPlaceId,
      input.sessionToken,
    );
    const type = classifyAreaType(fetched.types);
    if (!isHometownType(type)) {
      throw new ApiError(
        400,
        'INVALID_HOMETOWN',
        'Choose a city, province, or country.',
      );
    }

    const text = fetched.formattedAddress.slice(0, MAX_HOMETOWN_TEXT_LENGTH);
    if (text.length === 0) {
      throw new ApiError(
        400,
        'INVALID_HOMETOWN',
        'Choose a city, province, or country.',
      );
    }

    return {
      providerPlaceId: fetched.providerPlaceId,
      text,
      type,
      requiresGoogleAttribution: true,
    };
  }

  async resolveHometown(
    providerPlaceId: string,
  ): Promise<HometownDetailsResponseDto> {
    return this.hometownDetails({ providerPlaceId });
  }

  async resolveHometownLabel(providerPlaceId: string): Promise<string | null> {
    try {
      const resolved = await this.hometownDetails({ providerPlaceId });
      return resolved.text;
    } catch {
      return null;
    }
  }

  async nearby(input: NearbyPlacesDto): Promise<NearbyPlacesResponseDto> {
    if (!validCoordinates(input.latitude, input.longitude)) {
      throw new ApiError(
        400,
        'INVALID_LOCATION',
        'Enter valid latitude and longitude coordinates.',
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + PLACE_CACHE_TTL_MS);
    await this.quota?.consume('nearby');
    const pois = await this.client.searchNearby({
      latitude: input.latitude,
      longitude: input.longitude,
      radiusMeters: NEARBY_RADIUS_METERS,
      maxResultCount: NEARBY_MAX_RESULTS,
      rankPreference: 'DISTANCE',
    });

    if (pois.length > 0) {
      const items: NearbyPlaceItemDto[] = [];
      for (const poi of pois) {
        await this.repository.upsertBasicPlace(
          {
            providerPlaceId: poi.providerPlaceId,
            name: poi.name,
            address: poi.address,
            latitude: poi.latitude,
            longitude: poi.longitude,
            viewport: null,
            types: poi.types,
            photoResourceName: poi.photoResourceName,
            rating: poi.rating,
            userRatingCount: poi.userRatingCount,
            countryCode: null,
            countryName: null,
            regionCode: this.client.regionCode,
            isDetailed: false,
            fetchedAt: now,
            expiresAt,
          },
          now,
        );
        items.push({
          providerPlaceId: poi.providerPlaceId,
          name: poi.name,
          address: poi.address,
          latitude: poi.latitude,
          longitude: poi.longitude,
          distanceMeters: distanceMeters(
            input.latitude,
            input.longitude,
            poi.latitude,
            poi.longitude,
          ),
          kind: 'poi',
        });
      }

      return {
        items,
        provider: 'google',
        requiresGoogleAttribution: true,
      };
    }

    await this.quota?.consume('nearby');
    const area = await this.client.reverseGeocodeArea(
      input.latitude,
      input.longitude,
    );
    if (!area) {
      return {
        items: [],
        provider: 'google',
        requiresGoogleAttribution: true,
      };
    }

    await this.repository.upsertBasicPlace(
      {
        providerPlaceId: area.providerPlaceId,
        name: area.name,
        address: area.address || null,
        latitude: area.latitude,
        longitude: area.longitude,
        viewport: null,
        types: area.types,
        photoResourceName: null,
        rating: null,
        userRatingCount: null,
        countryCode: null,
        countryName: null,
        regionCode: this.client.regionCode,
        isDetailed: false,
        fetchedAt: now,
        expiresAt,
      },
      now,
    );

    return {
      items: [
        {
          providerPlaceId: area.providerPlaceId,
          name: area.name,
          address: area.address || null,
          latitude: area.latitude,
          longitude: area.longitude,
          distanceMeters: distanceMeters(
            input.latitude,
            input.longitude,
            area.latitude,
            area.longitude,
          ),
          kind: 'area',
        },
      ],
      provider: 'google',
      requiresGoogleAttribution: true,
    };
  }

  async photo(providerPlaceId: string): Promise<GooglePlacePhotoData> {
    const id = providerPlaceId.trim();
    if (!id) {
      throw new ApiError(
        404,
        'GOOGLE_PLACE_NOT_FOUND',
        'The requested place was not found.',
      );
    }

    const photoKey = photoCacheKeyOf(id);
    const cachedPhoto = await this.r2?.getCachedObject(photoKey);
    if (cachedPhoto) {
      this.metrics?.recordPlacesCache('photo', 'hit');
      return cachedPhoto;
    }

    this.metrics?.recordPlacesCache('photo', 'miss');

    let cached = await this.repository.findValidPlace(id);
    let photoResourceName = cached?.photoResourceName ?? null;

    if (!photoResourceName && !cached?.isDetailed) {
      await this.quota?.consume('details');
      const fetched = await this.client.getDetails(id);
      const now = new Date();
      await this.repository.upsertDetailedPlace({
        ...fetched,
        regionCode: this.client.regionCode,
        isDetailed: true,
        fetchedAt: now,
        expiresAt: new Date(now.getTime() + PLACE_CACHE_TTL_MS),
      });
      photoResourceName = fetched.photoResourceName;
      cached = null;
    }

    if (!photoResourceName) {
      throw new ApiError(
        404,
        'GOOGLE_PLACE_PHOTO_NOT_FOUND',
        'No photo is available for this place.',
      );
    }

    await this.quota?.consume('photo');
    const fetchedPhoto = await this.client.fetchPhoto(photoResourceName);
    await this.r2?.putCachedObject(
      photoKey,
      fetchedPhoto.contentType,
      fetchedPhoto.bytes,
    );
    return fetchedPhoto;
  }

  async trending(limit = 10, countryCode?: string) {
    const rows = await this.repository.findTrending(limit, countryCode);
    const items: TrendingPlaceItem[] = rows.map((row) => ({
      providerPlaceId: row.providerPlaceId,
      name: row.name,
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      photo: photoUrlOf(row.providerPlaceId, row.photoResourceName),
      rating: row.rating,
      userRatingCount: row.userRatingCount,
      countryCode: row.countryCode,
      countryName: row.countryName,
    }));

    return {
      items,
      provider: 'google' as const,
      requiresGoogleAttribution: items.length > 0,
    };
  }

  activities() {
    return {
      version: PLACE_ACTIVITIES_VERSION,
      items: PLACE_ACTIVITIES_CATALOG,
    };
  }

  findCached(
    providerPlaceId: string,
  ): Promise<GooglePlaceCacheDocument | null> {
    return this.repository.findValidPlace(providerPlaceId);
  }

  async suggestForTrip(
    trip: Trip,
    days: ItineraryDay[],
    query: TripPlaceSuggestionsQueryDto,
  ) {
    const anchorIds = parseAnchorIds(query.anchorPlaceIds);
    const radiusKm = query.radiusKm ?? DEFAULT_SUGGESTION_RADIUS_KM;
    const limit = query.limit ?? DEFAULT_SUGGESTION_LIMIT;

    if (
      radiusKm < MIN_SUGGESTION_RADIUS_KM ||
      radiusKm > MAX_SUGGESTION_RADIUS_KM
    ) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'The request is invalid.', {
        radiusKm: [
          `radiusKm must be between ${MIN_SUGGESTION_RADIUS_KM} and ${MAX_SUGGESTION_RADIUS_KM}.`,
        ],
      });
    }

    if (limit < 1 || limit > MAX_SUGGESTION_LIMIT) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'The request is invalid.', {
        limit: [`limit must be between 1 and ${MAX_SUGGESTION_LIMIT}.`],
      });
    }

    if (anchorIds.length > 0 && query.dayId) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'The request is invalid.', {
        anchorPlaceIds: ['anchorPlaceIds cannot be combined with dayId.'],
      });
    }

    if (anchorIds.length > MAX_ANCHOR_STOPS) {
      throw new ApiError(400, 'VALIDATION_FAILED', 'The request is invalid.', {
        anchorPlaceIds: [`Select at most ${MAX_ANCHOR_STOPS} anchor stops.`],
      });
    }

    const allStops = days.flatMap((day) => day.places);
    const existingProviderIds = new Set(
      allStops
        .map((stop) => stop.providerPlaceId)
        .filter((id): id is string => Boolean(id)),
    );

    if (anchorIds.length > 0) {
      return this.suggestNearAnchors(
        allStops,
        anchorIds,
        existingProviderIds,
        radiusKm,
        limit,
      );
    }

    return this.suggestGeneral(trip, existingProviderIds, limit);
  }

  private async suggestNearAnchors(
    stops: ItineraryPlace[],
    anchorIds: string[],
    existingProviderIds: Set<string>,
    radiusKm: number,
    limit: number,
  ) {
    const stopById = new Map(stops.map((stop) => [stop.id, stop]));
    const selected: ItineraryPlace[] = [];

    for (const anchorId of anchorIds) {
      const stop = stopById.get(anchorId);
      if (!stop) {
        throw new ApiError(
          404,
          'TRIP_PLACE_NOT_FOUND',
          'The selected stop does not belong to this trip.',
        );
      }
      selected.push(stop);
    }

    const located = selected.filter(
      (stop) =>
        typeof stop.latitude === 'number' && typeof stop.longitude === 'number',
    );
    if (located.length === 0) {
      throw new ApiError(
        422,
        'ANCHOR_LOCATION_REQUIRED',
        'Selected stops must have coordinates to find nearby suggestions.',
      );
    }

    const radiusMeters = Math.round(radiusKm * 1000);
    const candidates = new Map<string, PlaceSuggestionItem>();

    for (const anchor of located) {
      const anchorLat = anchor.latitude!;
      const anchorLng = anchor.longitude!;
      const places = await this.loadAnchorNearby(
        anchorLat,
        anchorLng,
        radiusMeters,
        radiusKm,
      );

      for (const place of places) {
        if (existingProviderIds.has(place.providerPlaceId)) {
          continue;
        }
        const meters = distanceMeters(
          anchorLat,
          anchorLng,
          place.latitude,
          place.longitude,
        );
        if (meters > radiusMeters) {
          continue;
        }

        const current = candidates.get(place.providerPlaceId);
        if (
          !current ||
          (current.distanceMeters !== null && meters < current.distanceMeters)
        ) {
          candidates.set(place.providerPlaceId, {
            provider: 'google',
            providerPlaceId: place.providerPlaceId,
            name: place.name,
            address: place.address,
            latitude: place.latitude,
            longitude: place.longitude,
            photo: photoUrlOf(place.providerPlaceId, place.photoResourceName),
            rating: place.rating,
            userRatingCount: place.userRatingCount,
            distanceMeters: meters,
            reasons: ['distance'],
          });
        }
      }
    }

    const items = [...candidates.values()]
      .sort((left, right) => {
        const distDiff =
          (left.distanceMeters ?? Number.MAX_SAFE_INTEGER) -
          (right.distanceMeters ?? Number.MAX_SAFE_INTEGER);
        if (distDiff !== 0) {
          return distDiff;
        }
        return (right.userRatingCount ?? 0) - (left.userRatingCount ?? 0);
      })
      .slice(0, limit);

    return {
      items,
      provider: 'google' as const,
      requiresGoogleAttribution: items.length > 0,
    };
  }

  private async suggestGeneral(
    trip: Trip,
    existingProviderIds: Set<string>,
    limit: number,
  ) {
    const destinationIds = trip.destinations
      .map((destination) => destination.providerPlaceId)
      .filter((id) => Boolean(id));
    const destinationEntries =
      await this.repository.findValidPlaces(destinationIds);
    const viewports = destinationEntries
      .map((entry) => entry.viewport)
      .filter((viewport): viewport is NonNullable<typeof viewport> =>
        Boolean(viewport),
      );

    const trendingRows = await this.repository.findTrending(limit * 3);
    const items: PlaceSuggestionItem[] = [];

    for (const row of trendingRows) {
      if (existingProviderIds.has(row.providerPlaceId)) {
        continue;
      }
      if (
        viewports.length > 0 &&
        row.latitude !== null &&
        row.longitude !== null &&
        !viewports.some(
          (vp) =>
            row.latitude! >= vp.southwestLatitude &&
            row.latitude! <= vp.northeastLatitude &&
            row.longitude! >= vp.southwestLongitude &&
            row.longitude! <= vp.northeastLongitude,
        )
      ) {
        continue;
      }

      items.push({
        provider: 'google',
        providerPlaceId: row.providerPlaceId,
        name: row.name,
        address: row.address,
        latitude: row.latitude,
        longitude: row.longitude,
        photo: photoUrlOf(row.providerPlaceId, row.photoResourceName),
        rating: row.rating,
        userRatingCount: row.userRatingCount,
        distanceMeters: null,
        reasons: ['popular'],
      });
      if (items.length >= limit) {
        break;
      }
    }

    return {
      items,
      provider: 'google' as const,
      requiresGoogleAttribution: items.length > 0,
    };
  }

  private async loadAnchorNearby(
    latitude: number,
    longitude: number,
    radiusMeters: number,
    radiusKm: number,
  ): Promise<CachedSuggestionPlace[]> {
    const key = `anchor:${round100m(latitude)}:${round100m(longitude)}:${radiusKm}`;
    const cached = await this.repository.findSuggestionCache(key);
    if (cached) {
      this.metrics?.recordPlacesCache('suggestions', 'hit');
      return cached.places;
    }

    this.metrics?.recordPlacesCache('suggestions', 'miss');
    await this.quota?.consume('nearby');
    const fetched = await this.client.searchNearby({
      latitude,
      longitude,
      radiusMeters,
      maxResultCount: 20,
      rankPreference: 'POPULARITY',
      includedTypes: NEARBY_SUGGESTION_TYPES,
    });

    const now = new Date();
    const placeExpiresAt = new Date(now.getTime() + PLACE_CACHE_TTL_MS);
    const suggestionExpiresAt = new Date(
      now.getTime() + SUGGESTION_CACHE_TTL_MS,
    );

    const mapped: CachedSuggestionPlace[] = fetched.map((place) => ({
      providerPlaceId: place.providerPlaceId,
      name: place.name,
      address: place.address,
      latitude: place.latitude,
      longitude: place.longitude,
      types: place.types,
      photoResourceName: place.photoResourceName,
      rating: place.rating,
      userRatingCount: place.userRatingCount,
    }));

    await this.repository.saveSuggestionCache(key, mapped, suggestionExpiresAt);
    for (const place of mapped) {
      await this.repository.upsertBasicPlace(
        {
          ...place,
          viewport: null,
          countryCode: null,
          countryName: null,
          regionCode: this.client.regionCode,
          isDetailed: false,
          fetchedAt: now,
          expiresAt: placeExpiresAt,
        },
        now,
      );
    }

    return mapped;
  }

  private toDetailsResponse(
    cached: GooglePlaceCacheDocument,
  ): PlaceDetailsResponseDto {
    return {
      provider: 'google',
      providerPlaceId: cached.providerPlaceId,
      name: cached.name,
      address: cached.address,
      latitude: cached.latitude,
      longitude: cached.longitude,
      photo: photoUrlOf(cached.providerPlaceId, cached.photoResourceName),
      cacheExpiresAt: cached.expiresAt,
      viewport: cached.viewport,
      rating: cached.rating,
      userRatingCount: cached.userRatingCount,
      countryCode: cached.countryCode,
      countryName: cached.countryName,
      requiresGoogleAttribution: true,
    };
  }
}
