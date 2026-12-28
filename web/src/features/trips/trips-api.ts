import { apiRequest } from '../../lib/api-client';
import type {
  AddTripPlaceInput,
  CreateTripInput,
  DayHistoryPage,
  TripDay,
  TripDetail,
  TripSummary,
  UpdateTripInput,
  UpdateTripPlaceInput,
} from '../../types/api';

export const fetchTripSummaries = () =>
  apiRequest<TripSummary[]>('/v1/trips/summaries');

export const fetchTripDetail = (tripId: string) =>
  apiRequest<TripDetail>(`/v1/trips/${encodeURIComponent(tripId)}`);

export const createTripApi = (input: CreateTripInput) =>
  apiRequest<TripDetail>('/v1/trips', {
    method: 'POST',
    body: input,
  });

export const updateTripApi = (tripId: string, input: UpdateTripInput) =>
  apiRequest<TripDetail>(`/v1/trips/${encodeURIComponent(tripId)}`, {
    method: 'PATCH',
    body: input,
  });

export const startTripApi = (tripId: string, expectedVersion: number) =>
  apiRequest<TripDetail>(`/v1/trips/${encodeURIComponent(tripId)}/start`, {
    method: 'POST',
    body: { expectedVersion },
  });

export const completeTripApi = (tripId: string, expectedVersion: number) =>
  apiRequest<TripDetail>(`/v1/trips/${encodeURIComponent(tripId)}/complete`, {
    method: 'POST',
    body: { expectedVersion },
  });

export const deleteTripApi = (tripId: string, version: number) =>
  apiRequest<void>(`/v1/trips/${encodeURIComponent(tripId)}`, {
    method: 'DELETE',
    headers: { 'If-Match': `"${version}"` },
  });

export const addTripPlaceApi = (
  tripId: string,
  dayId: string,
  input: AddTripPlaceInput,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places`,
    {
      method: 'POST',
      body: input,
    },
  );

export const updateTripPlaceApi = (
  tripId: string,
  dayId: string,
  placeId: string,
  input: UpdateTripPlaceInput,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places/${encodeURIComponent(placeId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );

export const removeTripPlaceApi = (
  tripId: string,
  dayId: string,
  placeId: string,
  expectedVersion: number,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places/${encodeURIComponent(placeId)}`,
    {
      method: 'DELETE',
      body: { expectedVersion },
    },
  );

export const reorderTripPlacesApi = (
  tripId: string,
  dayId: string,
  placeIds: string[],
  expectedVersion: number,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/places/order`,
    {
      method: 'POST',
      body: { placeIds, expectedVersion },
    },
  );

export const finalizeTripDayApi = (
  tripId: string,
  dayId: string,
  expectedVersion: number,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/finalize`,
    {
      method: 'POST',
      body: { expectedVersion },
    },
  );

export const unfinalizeTripDayApi = (
  tripId: string,
  dayId: string,
  expectedVersion: number,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/unfinalize`,
    {
      method: 'POST',
      body: { expectedVersion },
    },
  );

export const fetchDayHistoryApi = (
  tripId: string,
  dayId: string,
  page = 1,
  limit = 10,
) =>
  apiRequest<DayHistoryPage>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/history?page=${page}&limit=${limit}`,
  );

export const restoreDayRevisionApi = (
  tripId: string,
  dayId: string,
  targetVersion: number,
  expectedVersion: number,
) =>
  apiRequest<TripDay>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/history/${targetVersion}/restore`,
    {
      method: 'POST',
      body: { expectedVersion },
    },
  );
