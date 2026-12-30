import { Trip } from './trip.schema';
import { ItineraryDay } from './itinerary-day.schema';
import { toDayResponse } from './itinerary.mapper';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';

export const toTripResponse = (
  trip: Trip,
  days: ItineraryDay[],
  role: TripRole,
) => ({
  id: trip.id,
  name: trip.name,
  startDate: trip.startDate,
  numberOfDays: trip.numberOfDays,
  days: days.map((day) => toDayResponse(day)),
  status: trip.status,
  version: trip.version,
  createdAt: trip.createdAt,
  updatedAt: trip.updatedAt,
  role,
  memberCount: (trip.members ?? []).length + 1,
  destinations: (trip.destinations ?? []).map((destination) => ({
    provider: destination.provider,
    providerPlaceId: destination.providerPlaceId,
    placeId: destination.placeId,
  })),
  destination: (trip.destinations ?? [])[0] ?? null,
  note: trip.note ?? null,
  requireApproval: Boolean(trip.requireApproval),
  budgetMinor: trip.budgetMinor ?? null,
  startedAt: trip.startedAt ?? null,
  completedAt: trip.completedAt ?? null,
});

export const toTripSummary = (
  trip: Trip,
  days: ItineraryDay[],
  role: TripRole,
  coverPhotoUrl: string | null = null,
) => {
  const places = days.flatMap((day) => day.places ?? []);
  const names = places
    .map((place) => place.name)
    .filter((name): name is string => Boolean(name));

  return {
    id: trip.id,
    name: trip.name,
    startDate: trip.startDate,
    numberOfDays: trip.numberOfDays,
    status: trip.status,
    role,
    memberCount: (trip.members ?? []).length + 1,
    stopCount: places.length,
    previewPlaceNames: names.slice(0, 3),
    previewHasGoogleAttribution: places.some(
      (place) => place.provider === PlaceProvider.Google,
    ),
    coverPhotoUrl,
    budgetMinor: trip.budgetMinor ?? null,
    startedAt: trip.startedAt ?? null,
    completedAt: trip.completedAt ?? null,
  };
};
