import { apiRequest } from '../../lib/api-client';
import type {
  AddTripPlaceInput,
  ApproveProposalResponse,
  ChangeRequestAction,
  ChangeRequestVoteValue,
  CreateTripInput,
  DayChangeProposal,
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

export const fetchDayProposalsApi = (
  tripId: string,
  dayId: string,
  status: 'pending' | 'all' = 'pending',
) =>
  apiRequest<DayChangeProposal[]>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/proposals?status=${status}`,
  );

export const createDayProposalApi = (
  tripId: string,
  dayId: string,
  input: {
    action: ChangeRequestAction;
    payload: Record<string, unknown>;
    reason?: string;
    baseVersion: number;
  },
) =>
  apiRequest<DayChangeProposal>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/proposals`,
    {
      method: 'POST',
      body: input,
    },
  );

export const voteDayProposalApi = (
  tripId: string,
  dayId: string,
  proposalId: string,
  value: ChangeRequestVoteValue | null,
) =>
  apiRequest<DayChangeProposal>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/proposals/${encodeURIComponent(proposalId)}/vote`,
    {
      method: 'PUT',
      body: { value },
    },
  );

export const approveDayProposalApi = (
  tripId: string,
  dayId: string,
  proposalId: string,
  reviewNote?: string,
) =>
  apiRequest<ApproveProposalResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/proposals/${encodeURIComponent(proposalId)}/approve`,
    {
      method: 'POST',
      body: reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {},
    },
  );

export const rejectDayProposalApi = (
  tripId: string,
  dayId: string,
  proposalId: string,
  reviewNote?: string,
) =>
  apiRequest<DayChangeProposal>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/proposals/${encodeURIComponent(proposalId)}/reject`,
    {
      method: 'POST',
      body: reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {},
    },
  );

export const cancelDayProposalApi = (
  tripId: string,
  dayId: string,
  proposalId: string,
) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/days/${encodeURIComponent(dayId)}/proposals/${encodeURIComponent(proposalId)}`,
    {
      method: 'DELETE',
    },
  );
