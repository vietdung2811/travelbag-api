import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { AddTripPlaceDto } from './dto/add-trip-place.dto';
import { TripPlaceFieldsDto } from './dto/trip-place-fields.dto';
import { UpdateTripPlaceDto } from './dto/update-trip-place.dto';
import {
  ItineraryDay,
  ItineraryDayDocument,
  ItineraryPlace,
} from './itinerary-day.schema';
import { toDayResponse } from './itinerary.mapper';
import { ItineraryRepository } from './itinerary.repository';
import { Trip } from './trip.schema';
import { assertPlaceTimes } from './trip-days.validator';

type PlaceWrite = TripPlaceFieldsDto;

@Injectable()
export class ItineraryService {
  constructor(
    private readonly itinerary: ItineraryRepository,
    @Optional() private readonly realtime?: RealtimeEventsService,
  ) {}

  findByTrip(tripId: string): Promise<ItineraryDay[]> {
    return this.itinerary.findByTrip(tripId);
  }

  findByTripIds(tripIds: string[]): Promise<ItineraryDay[]> {
    return this.itinerary.findByTripIds(tripIds);
  }

  async updateDate(tripId: string, dayId: string, date: string): Promise<void> {
    await this.itinerary.updateDate(tripId, dayId, date);
  }

  async deleteByTrip(tripId: string): Promise<void> {
    await this.itinerary.deleteByTrip(tripId);
  }

  async replaceAll(
    trip: Trip,
    days: Array<{
      id: string;
      dayNumber: number;
      date: string;
      places: PlaceWrite[];
    }>,
  ) {
    const existing = await this.itinerary.findByTrip(trip.id);
    const existingById = new Map(existing.map((day) => [day.dayId, day]));

    for (const day of days) {
      const current = existingById.get(day.id);
      await this.itinerary.replaceDay(trip.id, day.id, {
        dayNumber: day.dayNumber,
        date: day.date,
        places: this.mergePlaces(day.id, day.places, current),
      });
    }

    await this.itinerary.deleteMissing(
      trip.id,
      days.map((day) => day.id),
    );
    return this.itinerary.findByTrip(trip.id);
  }

  async addPlace(trip: Trip, dayId: string, input: AddTripPlaceDto) {
    this.assertEditable(trip);
    assertPlaceTimes(input);

    const day = await this.requireDay(trip.id, dayId);
    const id = input.id ?? randomUUID();

    if (
      day.places.some((place) => place.id === id) ||
      (await this.itinerary.hasPlaceId(trip.id, id))
    ) {
      throw new ApiError(
        409,
        'PLACE_ALREADY_EXISTS',
        'A stop with this ID already exists in the trip.',
      );
    }

    const places = this.plainPlaces(day);
    const created = this.buildPlace(input, day.dayId, places.length, undefined);
    const insertIndex = this.resolveInsertIndex(places, created.startTime);
    places.splice(insertIndex, 0, created);
    places.forEach((place, position) => {
      place.position = position;
    });

    return this.writeDay(day, places, input.expectedVersion);
  }

  async updatePlace(
    trip: Trip,
    dayId: string,
    placeId: string,
    input: UpdateTripPlaceDto,
  ) {
    this.assertEditable(trip);
    assertPlaceTimes(input);

    const day = await this.requireDay(trip.id, dayId);
    const places = this.plainPlaces(day);
    const index = places.findIndex((place) => place.id === placeId);

    if (index < 0) {
      throw new ApiError(404, 'PLACE_NOT_FOUND', 'The stop was not found.');
    }

    places[index] = this.buildPlace(
      { ...input, id: placeId },
      day.dayId,
      places[index].position,
      places[index],
    );
    return this.writeDay(day, places, input.expectedVersion);
  }

  async removePlace(
    trip: Trip,
    dayId: string,
    placeId: string,
    expectedVersion: number,
  ) {
    this.assertEditable(trip);

    const day = await this.requireDay(trip.id, dayId);
    const places = this.plainPlaces(day);
    const index = places.findIndex((place) => place.id === placeId);

    if (index < 0) {
      throw new ApiError(404, 'PLACE_NOT_FOUND', 'The stop was not found.');
    }

    places.splice(index, 1);
    places.forEach((place, position) => {
      place.position = position;
    });

    return this.writeDay(day, places, expectedVersion);
  }

  async reorder(
    trip: Trip,
    dayId: string,
    placeIds: string[],
    expectedVersion: number,
  ) {
    this.assertEditable(trip);

    const day = await this.requireDay(trip.id, dayId);
    const places = this.plainPlaces(day);
    const current = places.map((place) => place.id).sort();
    const requested = [...placeIds].sort();

    if (
      current.length !== requested.length ||
      current.some((id, index) => id !== requested[index])
    ) {
      const unknown = placeIds.filter((id) => !current.includes(id));
      const missing = current.filter((id) => !placeIds.includes(id));
      throw new ApiError(
        400,
        'PLACE_ORDER_MISMATCH',
        'The order must list every stop of the day exactly once.',
        {
          placeIds: [
            ...unknown.map((id) => `Unknown stop: ${id}.`),
            ...missing.map((id) => `Missing stop: ${id}.`),
          ],
        },
      );
    }

    const byId = new Map(places.map((place) => [place.id, place]));
    const ordered = placeIds.map((id, position) => {
      const place = byId.get(id)!;
      place.position = position;
      return place;
    });

    return this.writeDay(day, ordered, expectedVersion);
  }

  private async writeDay(
    day: ItineraryDayDocument,
    places: ItineraryPlace[],
    expectedVersion: number,
  ) {
    const updated = await this.itinerary.replacePlaces(
      day.tripId,
      day.dayId,
      expectedVersion,
      places,
    );

    if (!updated) {
      const current = await this.itinerary.findDay(day.tripId, day.dayId);
      throw new ApiError(
        409,
        'ITINERARY_VERSION_CONFLICT',
        'The itinerary changed. Refresh and try again.',
        undefined,
        current?.version,
      );
    }

    await this.realtime?.emitTripEvent(day.tripId, 'itinerary:updated', {
      tripId: day.tripId,
      dayId: day.dayId,
      version: updated.version,
    });

    return toDayResponse(updated);
  }

  private async requireDay(
    tripId: string,
    dayId: string,
  ): Promise<ItineraryDayDocument> {
    const day = await this.itinerary.findDay(tripId, dayId);

    if (!day) {
      throw new ApiError(
        404,
        'ITINERARY_DAY_NOT_FOUND',
        'The itinerary day was not found.',
      );
    }

    return day;
  }

  private assertEditable(trip: Trip): void {
    if (trip.status === TripStatus.Completed) {
      throw new ApiError(
        403,
        'TRIP_EDIT_FORBIDDEN',
        'Completed trips can no longer be edited.',
      );
    }
  }

  private plainPlaces(day: ItineraryDayDocument): ItineraryPlace[] {
    const raw = day.toObject() as { places: ItineraryPlace[] };
    return raw.places.map((place) => ({ ...place }));
  }

  private resolveInsertIndex(
    places: ItineraryPlace[],
    startTime: string | null,
  ): number {
    if (!startTime) {
      return places.length;
    }

    const firstLaterIndex = places.findIndex(
      (place) => place.startTime !== null && place.startTime > startTime,
    );
    if (firstLaterIndex >= 0) {
      return firstLaterIndex;
    }

    let lastTimedIndex = -1;
    for (let index = places.length - 1; index >= 0; index -= 1) {
      if (places[index].startTime !== null) {
        lastTimedIndex = index;
        break;
      }
    }

    return lastTimedIndex >= 0 ? lastTimedIndex + 1 : 0;
  }

  private mergePlaces(
    dayId: string,
    input: PlaceWrite[],
    day?: ItineraryDay,
  ): ItineraryPlace[] {
    const existing = new Map(
      (day?.places ?? []).map((place) => [place.id, place]),
    );

    return input.map((place) => {
      const current = existing.get(place.id!);
      return this.buildPlace(
        place,
        dayId,
        place.position ?? current?.position ?? 0,
        current ?? undefined,
        place.position,
      );
    });
  }

  private buildPlace(
    input: PlaceWrite,
    dayId: string,
    position: number,
    existing?: ItineraryPlace,
    explicitPosition?: number,
  ): ItineraryPlace {
    const now = new Date();
    const keep = <T>(value: T | undefined | null, fallback: T): T =>
      value === undefined || value === null ? fallback : value;

    return {
      id: input.id ?? existing?.id ?? randomUUID(),
      dayId,
      position: explicitPosition ?? position,
      name: keep(input.name, existing?.name ?? null),
      note:
        input.note === undefined
          ? (existing?.note ?? null)
          : input.note.trim() || null,
      provider: keep(
        input.provider,
        existing?.provider ?? PlaceProvider.Manual,
      ),
      providerPlaceId: keep(
        input.providerPlaceId,
        existing?.providerPlaceId ?? null,
      ),
      placeId: keep(input.placeId, existing?.placeId ?? null),
      address: keep(input.address, existing?.address ?? null),
      latitude: keep(input.latitude, existing?.latitude ?? null),
      longitude: keep(input.longitude, existing?.longitude ?? null),
      photo: keep(input.photo, existing?.photo ?? null),
      startTime: keep(input.startTime, existing?.startTime ?? null) || null,
      endTime: keep(input.endTime, existing?.endTime ?? null) || null,
      activity: keep(input.activity, existing?.activity ?? null),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  }
}
