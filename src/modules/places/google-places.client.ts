import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiError } from '../../common/errors/api-error';
import type { PlacesConfig } from '../../config/configuration';
import {
  GOOGLE_GEOCODE_BASE_URL,
  GOOGLE_PLACES_BASE_URL,
  PHOTO_MAX_WIDTH_PX,
} from './places.constants';

export type LocationBiasInput = {
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export type GoogleAutocompletePrediction = {
  placeId: string;
  text: string;
  mainText: string;
  secondaryText: string;
  types: string[];
};

export type GooglePlaceDetailsData = {
  providerPlaceId: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  viewport: {
    southwestLatitude: number;
    southwestLongitude: number;
    northeastLatitude: number;
    northeastLongitude: number;
  } | null;
  types: string[];
  photoResourceName: string | null;
  rating: number | null;
  userRatingCount: number | null;
  countryCode: string | null;
  countryName: string | null;
};

export type GoogleHometownDetailsData = {
  providerPlaceId: string;
  formattedAddress: string;
  types: string[];
};

export type GoogleNearbyPlaceData = {
  providerPlaceId: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  types: string[];
  photoResourceName: string | null;
  rating: number | null;
  userRatingCount: number | null;
};

export type GoogleGeocodeAreaData = {
  providerPlaceId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  types: string[];
};

export type GooglePlacePhotoData = {
  bytes: Buffer;
  contentType: string;
};

type RawAutocompleteResponse = {
  suggestions?: Array<{
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
      types?: string[];
    };
  }>;
};

type RawPlaceResponse = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  viewport?: {
    low?: { latitude?: number; longitude?: number };
    high?: { latitude?: number; longitude?: number };
  };
  types?: string[];
  photos?: Array<{ name?: string }>;
  rating?: number;
  userRatingCount?: number;
  addressComponents?: Array<{
    longText?: string;
    shortText?: string;
    types?: string[];
  }>;
};

type RawNearbyResponse = {
  places?: RawPlaceResponse[];
};

type RawGeocodeResponse = {
  status?: string;
  results?: Array<{
    place_id?: string;
    formatted_address?: string;
    types?: string[];
    address_components?: Array<{
      long_name?: string;
      types?: string[];
    }>;
    geometry?: {
      location?: { lat?: number; lng?: number };
    };
  }>;
};

const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
const AREA_GEOCODE_PRIORITY = [
  'sublocality_level_1',
  'sublocality',
  'locality',
  'administrative_area_level_3',
  'administrative_area_level_2',
  'administrative_area_level_1',
  'country',
];

@Injectable()
export class GooglePlacesClient {
  private readonly logger = new Logger(GooglePlacesClient.name);
  private readonly config: PlacesConfig;

  constructor(config: ConfigService) {
    this.config = config.getOrThrow<PlacesConfig>('places');
  }

  get enabled(): boolean {
    return this.config.apiKey.trim().length > 0;
  }

  get regionCode(): string {
    return this.config.regionCode;
  }

  async autocomplete(params: {
    input: string;
    sessionToken?: string;
    locationBias?: LocationBiasInput;
    includedPrimaryTypes?: readonly string[];
  }): Promise<GoogleAutocompletePrediction[]> {
    const apiKey = this.requireApiKey();
    const body: Record<string, unknown> = {
      input: params.input,
      languageCode: this.config.languageCode,
      regionCode: this.config.regionCode,
    };

    if (params.sessionToken) {
      body.sessionToken = params.sessionToken;
    }
    if (params.includedPrimaryTypes && params.includedPrimaryTypes.length > 0) {
      body.includedPrimaryTypes = [...params.includedPrimaryTypes];
    }
    if (params.locationBias) {
      body.locationBias = {
        circle: {
          center: {
            latitude: params.locationBias.latitude,
            longitude: params.locationBias.longitude,
          },
          radius: params.locationBias.radiusMeters,
        },
      };
    }

    const payload = await this.requestJson<RawAutocompleteResponse>(
      `${GOOGLE_PLACES_BASE_URL}/places:autocomplete`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types',
        },
        body: JSON.stringify(body),
      },
      'GOOGLE_PLACES_UNAVAILABLE',
    );

    const results: GoogleAutocompletePrediction[] = [];
    for (const entry of payload.suggestions ?? []) {
      const prediction = entry.placePrediction;
      if (!prediction?.placeId) {
        continue;
      }
      const text = prediction.text?.text?.trim() ?? '';
      const mainText =
        prediction.structuredFormat?.mainText?.text?.trim() || text;
      const secondaryText =
        prediction.structuredFormat?.secondaryText?.text?.trim() ?? '';
      results.push({
        placeId: prediction.placeId,
        text: text || mainText,
        mainText,
        secondaryText,
        types: prediction.types ?? [],
      });
    }

    return results;
  }

  async getDetails(
    providerPlaceId: string,
    sessionToken?: string,
  ): Promise<GooglePlaceDetailsData> {
    const apiKey = this.requireApiKey();
    const query = new URLSearchParams({
      languageCode: this.config.languageCode,
      regionCode: this.config.regionCode,
    });
    if (sessionToken) {
      query.set('sessionToken', sessionToken);
    }

    const raw = await this.requestJson<RawPlaceResponse>(
      `${GOOGLE_PLACES_BASE_URL}/places/${encodeURIComponent(providerPlaceId)}?${query.toString()}`,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'id,displayName,formattedAddress,location,viewport,types,photos,rating,userRatingCount,addressComponents',
        },
      },
      'GOOGLE_PLACES_UNAVAILABLE',
      true,
    );

    const country = this.extractCountry(raw.addressComponents);

    return {
      providerPlaceId: raw.id ?? providerPlaceId,
      name: raw.displayName?.text?.trim() || raw.formattedAddress || 'Place',
      address: raw.formattedAddress?.trim() || null,
      latitude: raw.location?.latitude ?? null,
      longitude: raw.location?.longitude ?? null,
      viewport: this.extractViewport(raw.viewport),
      types: raw.types ?? [],
      photoResourceName: raw.photos?.[0]?.name ?? null,
      rating: typeof raw.rating === 'number' ? raw.rating : null,
      userRatingCount:
        typeof raw.userRatingCount === 'number' ? raw.userRatingCount : null,
      countryCode: country.code,
      countryName: country.name,
    };
  }

  async getHometownDetails(
    providerPlaceId: string,
    sessionToken?: string,
  ): Promise<GoogleHometownDetailsData> {
    const apiKey = this.requireApiKey();
    const query = new URLSearchParams({
      languageCode: this.config.languageCode,
      regionCode: this.config.regionCode,
    });
    if (sessionToken) {
      query.set('sessionToken', sessionToken);
    }

    const raw = await this.requestJson<RawPlaceResponse>(
      `${GOOGLE_PLACES_BASE_URL}/places/${encodeURIComponent(providerPlaceId)}?${query.toString()}`,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'id,formattedAddress,types',
        },
      },
      'GOOGLE_PLACES_UNAVAILABLE',
      true,
    );

    return {
      providerPlaceId: raw.id ?? providerPlaceId,
      formattedAddress: raw.formattedAddress?.trim() ?? '',
      types: raw.types ?? [],
    };
  }

  async searchNearby(params: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
    maxResultCount: number;
    rankPreference: 'DISTANCE' | 'POPULARITY';
    includedTypes?: readonly string[];
  }): Promise<GoogleNearbyPlaceData[]> {
    const apiKey = this.requireApiKey();
    const body: Record<string, unknown> = {
      languageCode: this.config.languageCode,
      regionCode: this.config.regionCode,
      maxResultCount: params.maxResultCount,
      rankPreference: params.rankPreference,
      locationRestriction: {
        circle: {
          center: {
            latitude: params.latitude,
            longitude: params.longitude,
          },
          radius: params.radiusMeters,
        },
      },
    };

    if (params.includedTypes && params.includedTypes.length > 0) {
      body.includedTypes = [...params.includedTypes];
    }

    const payload = await this.requestJson<RawNearbyResponse>(
      `${GOOGLE_PLACES_BASE_URL}/places:searchNearby`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask':
            'places.id,places.displayName,places.formattedAddress,places.location,places.types,places.photos,places.rating,places.userRatingCount',
        },
        body: JSON.stringify(body),
      },
      'GOOGLE_PLACES_UNAVAILABLE',
    );

    const results: GoogleNearbyPlaceData[] = [];
    for (const place of payload.places ?? []) {
      if (
        !place.id ||
        typeof place.location?.latitude !== 'number' ||
        typeof place.location?.longitude !== 'number'
      ) {
        continue;
      }
      results.push({
        providerPlaceId: place.id,
        name:
          place.displayName?.text?.trim() || place.formattedAddress || 'Place',
        address: place.formattedAddress?.trim() || null,
        latitude: place.location.latitude,
        longitude: place.location.longitude,
        types: place.types ?? [],
        photoResourceName: place.photos?.[0]?.name ?? null,
        rating: typeof place.rating === 'number' ? place.rating : null,
        userRatingCount:
          typeof place.userRatingCount === 'number'
            ? place.userRatingCount
            : null,
      });
    }

    return results;
  }

  async reverseGeocodeArea(
    latitude: number,
    longitude: number,
  ): Promise<GoogleGeocodeAreaData | null> {
    const apiKey = this.requireApiKey();
    const query = new URLSearchParams({
      latlng: `${latitude},${longitude}`,
      language: this.config.languageCode,
      key: apiKey,
    });

    const payload = await this.requestJson<RawGeocodeResponse>(
      `${GOOGLE_GEOCODE_BASE_URL}?${query.toString()}`,
      { method: 'GET' },
      'GOOGLE_GEOCODING_UNAVAILABLE',
    );

    if (payload.status === 'ZERO_RESULTS') {
      return null;
    }

    if (payload.status && payload.status !== 'OK') {
      throw new ApiError(
        503,
        'GOOGLE_GEOCODING_UNAVAILABLE',
        'Location lookup is temporarily unavailable.',
      );
    }

    const candidates = payload.results ?? [];
    for (const targetType of AREA_GEOCODE_PRIORITY) {
      const match = candidates.find(
        (item) =>
          item.place_id &&
          item.types?.includes(targetType) &&
          typeof item.geometry?.location?.lat === 'number' &&
          typeof item.geometry?.location?.lng === 'number',
      );
      if (match?.place_id && match.geometry?.location) {
        const componentName = match.address_components?.find((component) =>
          component.types?.includes(targetType),
        )?.long_name;
        const address = match.formatted_address?.trim() ?? '';
        return {
          providerPlaceId: match.place_id,
          name: componentName?.trim() || address || 'Area',
          address,
          latitude: match.geometry.location.lat!,
          longitude: match.geometry.location.lng!,
          types: match.types ?? [],
        };
      }
    }

    return null;
  }

  async fetchPhoto(photoResourceName: string): Promise<GooglePlacePhotoData> {
    const apiKey = this.requireApiKey();
    const url = `${GOOGLE_PLACES_BASE_URL}/${photoResourceName}/media?maxWidthPx=${PHOTO_MAX_WIDTH_PX}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { 'X-Goog-Api-Key': apiKey },
      });
    } catch (error) {
      this.logger.warn(`Google photo request failed: ${this.messageOf(error)}`);
      throw this.unavailable('GOOGLE_PLACES_UNAVAILABLE');
    }

    if (response.status === 404) {
      throw new ApiError(
        404,
        'GOOGLE_PLACE_PHOTO_NOT_FOUND',
        'No photo is available for this place.',
      );
    }
    if (response.status === 429) {
      throw this.rateLimited();
    }
    if (!response.ok) {
      throw this.unavailable('GOOGLE_PLACES_UNAVAILABLE');
    }

    const contentType =
      response.headers.get('content-type')?.split(';')[0]?.trim() ||
      'image/jpeg';
    const bytes = Buffer.from(await response.arrayBuffer());
    return { bytes, contentType };
  }

  private async requestJson<T>(
    url: string,
    init: RequestInit,
    unavailableCode: string,
    mapNotFound = false,
  ): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      this.logger.warn(`Google request failed: ${this.messageOf(error)}`);
      throw this.unavailable(unavailableCode);
    }

    if (mapNotFound && response.status === 404) {
      throw new ApiError(
        404,
        'GOOGLE_PLACE_NOT_FOUND',
        'The requested place was not found.',
      );
    }
    if (response.status === 429) {
      throw this.rateLimited();
    }
    if (!response.ok) {
      this.logger.warn(`Google responded with HTTP ${response.status}`);
      throw this.unavailable(unavailableCode);
    }

    return (await response.json()) as T;
  }

  private requireApiKey(): string {
    if (!this.enabled) {
      throw this.unavailable('GOOGLE_PLACES_UNAVAILABLE');
    }
    return this.config.apiKey.trim();
  }

  private extractViewport(viewport?: RawPlaceResponse['viewport']) {
    const low = viewport?.low;
    const high = viewport?.high;
    if (
      typeof low?.latitude !== 'number' ||
      typeof low?.longitude !== 'number' ||
      typeof high?.latitude !== 'number' ||
      typeof high?.longitude !== 'number'
    ) {
      return null;
    }
    return {
      southwestLatitude: low.latitude,
      southwestLongitude: low.longitude,
      northeastLatitude: high.latitude,
      northeastLongitude: high.longitude,
    };
  }

  private extractCountry(components?: RawPlaceResponse['addressComponents']): {
    code: string | null;
    name: string | null;
  } {
    const country = components?.find((component) =>
      component.types?.includes('country'),
    );
    const shortText = country?.shortText?.trim().toUpperCase() ?? '';
    if (!COUNTRY_CODE_PATTERN.test(shortText)) {
      return { code: null, name: null };
    }
    return {
      code: shortText,
      name: country?.longText?.trim() || null,
    };
  }

  private unavailable(code: string): ApiError {
    return new ApiError(
      503,
      code,
      'Google Places service is currently unavailable.',
    );
  }

  private rateLimited(): ApiError {
    return new ApiError(
      429,
      'PLACE_SEARCH_RATE_LIMITED',
      'Too many place search requests. Try again shortly.',
    );
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
