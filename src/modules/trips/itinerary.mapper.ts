import { ItineraryDayDocument, ItineraryPlace } from './itinerary-day.schema';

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

export const toDayResponse = (day: ItineraryDayDocument) => ({
  id: day.dayId,
  tripId: day.tripId,
  dayNumber: day.dayNumber,
  date: day.date,
  version: day.version,
  places: day.places.map((place) => toPlaceResponse(place, day.dayId)),
});
