import { PlaceActivity } from '../../shared/enums/place-activity.enum';

export const PLACE_CACHE_TTL_DAYS = 29;
export const PLACE_CACHE_TTL_MS = PLACE_CACHE_TTL_DAYS * 86_400_000;
export const SUGGESTION_CACHE_TTL_MS = 6 * 3_600_000;
export const AUTOCOMPLETE_CACHE_TTL_MS = 10 * 60_000;
export const NEARBY_RADIUS_METERS = 150;
export const NEARBY_MAX_RESULTS = 5;
export const MAX_HOMETOWN_TEXT_LENGTH = 100;
export const DEFAULT_SUGGESTION_RADIUS_KM = 3;
export const MIN_SUGGESTION_RADIUS_KM = 0.5;
export const MAX_SUGGESTION_RADIUS_KM = 20;
export const DEFAULT_SUGGESTION_LIMIT = 20;
export const MAX_SUGGESTION_LIMIT = 50;
export const MAX_ANCHOR_STOPS = 5;
export const GOOGLE_PLACES_BASE_URL = 'https://places.googleapis.com/v1';
export const GOOGLE_GEOCODE_BASE_URL =
  'https://maps.googleapis.com/maps/api/geocode/json';
export const PHOTO_MAX_WIDTH_PX = 1200;

export const NEARBY_SUGGESTION_TYPES = [
  'tourist_attraction',
  'museum',
  'park',
  'historical_landmark',
  'cultural_landmark',
  'place_of_worship',
  'shopping_mall',
  'restaurant',
  'cafe',
  'beach',
] as const;

export const AREA_AUTOCOMPLETE_TYPES = ['(regions)'] as const;
export const HOMETOWN_AUTOCOMPLETE_TYPES = [
  'locality',
  'administrative_area_level_1',
  'country',
] as const;

export type AreaType = 'city' | 'province' | 'country' | 'region';
export type HometownType = 'city' | 'province' | 'country';

export type PlaceActivityItem = {
  key: PlaceActivity;
  label: string;
};

export const PLACE_ACTIVITIES_VERSION = '1';

export const PLACE_ACTIVITIES_CATALOG: PlaceActivityItem[] = [
  { key: PlaceActivity.Sightseeing, label: 'Sightseeing' },
  { key: PlaceActivity.Dining, label: 'Food & drink' },
  { key: PlaceActivity.Cafe, label: 'Cafe' },
  { key: PlaceActivity.Shopping, label: 'Shopping' },
  { key: PlaceActivity.Lodging, label: 'Lodging' },
  { key: PlaceActivity.Photo, label: 'Photo spot' },
  { key: PlaceActivity.Entertainment, label: 'Entertainment' },
  { key: PlaceActivity.Worship, label: 'Culture & worship' },
  { key: PlaceActivity.Beach, label: 'Beach' },
  { key: PlaceActivity.Outdoor, label: 'Outdoors' },
  { key: PlaceActivity.Other, label: 'Other' },
];
