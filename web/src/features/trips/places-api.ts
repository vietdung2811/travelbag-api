import { apiRequest } from '../../lib/api-client';
import type {
  PlaceActivity,
  PlaceAutocompleteResponse,
  PlaceDetailsResponse,
  PlaceLocationBias,
} from '../../types/api';

export const autocompletePlacesApi = (params: {
  input: string;
  sessionToken?: string;
  locationBias?: PlaceLocationBias;
}) =>
  apiRequest<PlaceAutocompleteResponse>('/v1/places/autocomplete', {
    method: 'POST',
    body: {
      input: params.input,
      ...(params.sessionToken ? { sessionToken: params.sessionToken } : {}),
      ...(params.locationBias ? { locationBias: params.locationBias } : {}),
    },
  });

export const fetchPlaceDetailsApi = (params: {
  providerPlaceId: string;
  sessionToken?: string;
}) =>
  apiRequest<PlaceDetailsResponse>('/v1/places/details', {
    method: 'POST',
    body: {
      providerPlaceId: params.providerPlaceId,
      ...(params.sessionToken ? { sessionToken: params.sessionToken } : {}),
    },
  });

export const PLACE_ACTIVITY_OPTIONS: Array<{
  value: PlaceActivity;
  label: string;
}> = [
  { value: 'sightseeing', label: 'Tham quan' },
  { value: 'dining', label: 'Ăn uống' },
  { value: 'cafe', label: 'Cà phê' },
  { value: 'shopping', label: 'Mua sắm' },
  { value: 'lodging', label: 'Lưu trú' },
  { value: 'photo', label: 'Chụp ảnh' },
  { value: 'entertainment', label: 'Giải trí' },
  { value: 'worship', label: 'Văn hoá & tâm linh' },
  { value: 'beach', label: 'Biển' },
  { value: 'outdoor', label: 'Ngoài trời' },
  { value: 'other', label: 'Khác' },
];

export const placeActivityLabel = (activity: string | null): string | null => {
  if (!activity) {
    return null;
  }
  return (
    PLACE_ACTIVITY_OPTIONS.find((item) => item.value === activity)?.label ??
    activity
  );
};
