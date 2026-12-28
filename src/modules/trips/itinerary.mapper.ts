import { ItineraryDay, ItineraryPlace } from './itinerary-day.schema';
import { ItineraryDayRevisionDocument } from './itinerary-day-revision.schema';

export const toPlaceResponse = (place: ItineraryPlace, dayId: string) => ({
  id: place.id,
  dayId,
  name: place.name,
  note: place.note,
  position: place.position,
  provider: place.provider,
  providerPlaceId: place.providerPlaceId,
  placeId: place.placeId,
  address: place.address,
  latitude: place.latitude,
  longitude: place.longitude,
  photo: place.photo,
  startTime: place.startTime,
  endTime: place.endTime,
  activity: place.activity,
  createdAt: place.createdAt,
  updatedAt: place.updatedAt,
});

export const toDayResponse = (day: ItineraryDay) => ({
  id: day.dayId,
  tripId: day.tripId,
  dayNumber: day.dayNumber,
  date: day.date,
  version: day.version,
  isFinalized: Boolean(day.isFinalized),
  finalizedAt: day.finalizedAt ?? null,
  finalizedBy: day.finalizedBy ?? null,
  finalizedByName: day.finalizedByName ?? null,
  places: (day.places ?? []).map((place) => toPlaceResponse(place, day.dayId)),
});

export const toRevisionResponse = (revision: ItineraryDayRevisionDocument) => ({
  id: revision._id.toString(),
  tripId: revision.tripId,
  dayId: revision.dayId,
  version: revision.version,
  action: revision.action,
  actorId: revision.actorId ?? null,
  actorName: revision.actorName,
  summary: revision.summary,
  details: revision.details ?? null,
  placeCount: (revision.snapshotPlaces ?? []).length,
  createdAt: revision.createdAt ?? new Date(),
});
