import { Injectable, Optional } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { MediaService } from '../media/media.service';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { CreateTripDto, TripDestinationDto } from './dto/create-trip.dto';
import { TripLifecycleDto } from './dto/trip-lifecycle.dto';
import { UpdateTripDto } from './dto/update-trip.dto';
import { ItineraryDay } from './itinerary-day.schema';
import { ItineraryService } from './itinerary.service';
import { TripMemoriesRepository } from './trip-memories.repository';
import { toTripResponse, toTripSummary } from './trips.mapper';
import { TripsRepository } from './trips.repository';
import { Trip, TripDestination } from './trip.schema';
import { addDays, validateTripDays } from './trip-days.validator';

const versionConflict = (currentVersion?: number) =>
  new ApiError(
    409,
    'TRIP_VERSION_CONFLICT',
    'The trip was updated by another client.',
    undefined,
    currentVersion,
  );

const groupDays = (days: ItineraryDay[]): Map<string, ItineraryDay[]> => {
  const grouped = new Map<string, ItineraryDay[]>();

  for (const day of days) {
    const bucket = grouped.get(day.tripId) ?? [];
    bucket.push(day);
    grouped.set(day.tripId, bucket);
  }

  return grouped;
};

@Injectable()
export class TripsService {
  constructor(
    private readonly trips: TripsRepository,
    private readonly itinerary: ItineraryService,
    private readonly memories: TripMemoriesRepository,
    @Optional() private readonly realtime?: RealtimeEventsService,
    @Optional() private readonly media?: MediaService,
  ) {}

  async list(userId: string) {
    const documents = await this.trips.listForUser(userId);
    const days = groupDays(
      await this.itinerary.findByTripIds(documents.map((trip) => trip.id)),
    );

    return documents.map((trip) =>
      toTripResponse(trip, days.get(trip.id) ?? [], this.roleOf(trip, userId)),
    );
  }

  async summaries(userId: string) {
    const documents = await this.trips.listForUser(userId);
    const tripIds = documents.map((trip) => trip.id);
    const [dayDocs, latestPhotos] = await Promise.all([
      this.itinerary.findByTripIds(tripIds),
      this.memories.findLatestPhotosByTripIds(tripIds),
    ]);
    const days = groupDays(dayDocs);

    const coverUrls = new Map<string, string | null>();
    if (this.media && latestPhotos.size > 0) {
      const mediaService = this.media;
      await Promise.all(
        Array.from(latestPhotos.entries()).map(
          async ([tripId, { authorId, photoId }]) => {
            const asset = await mediaService.optional(authorId, photoId);
            coverUrls.set(
              tripId,
              asset?.feedUrl ?? asset?.thumbnailUrl ?? null,
            );
          },
        ),
      );
    }

    return documents.map((trip) =>
      toTripSummary(
        trip,
        days.get(trip.id) ?? [],
        this.roleOf(trip, userId),
        coverUrls.get(trip.id) ?? null,
      ),
    );
  }

  async view(trip: Trip, userId: string) {
    return toTripResponse(
      trip,
      await this.itinerary.findByTrip(trip.id),
      this.roleOf(trip, userId),
    );
  }

  async create(userId: string, input: CreateTripDto) {
    if (await this.trips.exists(input.id)) {
      throw new ApiError(
        409,
        'TRIP_ID_ALREADY_EXISTS',
        'A trip with this ID already exists.',
      );
    }

    validateTripDays(input);

    const created = await this.trips.create({
      id: input.id,
      ownerId: userId,
      name: input.name,
      startDate: input.startDate,
      numberOfDays: input.numberOfDays,
      members: [],
      destinations: (input.destinations ?? []).map((destination) =>
        this.toDestination(destination),
      ),
      note: input.note?.trim() || null,
      requireApproval: Boolean(input.requireApproval),
      budgetMinor: input.budgetMinor ?? null,
      status: TripStatus.Draft,
      version: 1,
    });

    const days = await this.itinerary.replaceAll(created, input.days);
    return toTripResponse(created, days, TripRole.Owner);
  }

  async update(trip: Trip, userId: string, input: UpdateTripDto) {
    const role = this.requireEditor(trip, userId);

    if (trip.status === TripStatus.Completed) {
      throw new ApiError(
        403,
        'TRIP_EDIT_FORBIDDEN',
        'Completed trips can no longer be edited.',
      );
    }

    if (role === TripRole.Editor && this.changesDetails(trip, input)) {
      throw new ApiError(
        403,
        'TRIP_DETAILS_OWNER_ONLY',
        'Only the trip owner can change its name, destinations or dates.',
      );
    }

    if (input.expectedVersion !== trip.version) {
      throw versionConflict(trip.version);
    }

    if (input.days) {
      validateTripDays({
        id: trip.id,
        startDate: input.startDate ?? trip.startDate,
        numberOfDays: input.numberOfDays ?? trip.numberOfDays,
        days: input.days,
      });
    }

    const update: Record<string, unknown> = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.startDate !== undefined) update.startDate = input.startDate;
    if (input.numberOfDays !== undefined)
      update.numberOfDays = input.numberOfDays;
    if (input.note !== undefined && input.note !== null)
      update.note = input.note.trim() || null;
    if (input.requireApproval !== undefined)
      update.requireApproval = Boolean(input.requireApproval);
    if (input.budgetMinor !== undefined)
      update.budgetMinor = input.budgetMinor ?? null;
    if (input.destinations !== undefined)
      update.destinations = input.destinations.map((destination) =>
        this.toDestination(destination),
      );

    const updated = await this.trips.updateWithVersion(
      trip.id,
      input.expectedVersion,
      update,
    );
    if (!updated) {
      throw versionConflict((await this.trips.findById(trip.id))?.version);
    }

    const days = input.days
      ? await this.itinerary.replaceAll(updated, input.days)
      : await this.itinerary.findByTrip(trip.id);
    await this.realtime?.emitTripEvent(trip.id, 'trip:updated', {
      tripId: trip.id,
      actorId: userId,
      version: updated.version,
    });
    return toTripResponse(updated, days, role);
  }

  async start(trip: Trip, userId: string, input: TripLifecycleDto) {
    const role = this.requireEditor(trip, userId);
    this.requireVersion(trip, input.expectedVersion);

    if (trip.status !== TripStatus.Draft) {
      throw new ApiError(
        409,
        'TRIP_STATUS_CONFLICT',
        'Only a draft trip can be started.',
      );
    }

    const shift = Boolean(input.shiftToToday && input.today);
    const update: Record<string, unknown> = {
      status: TripStatus.Active,
      startedAt: new Date(),
    };
    if (shift) update.startDate = input.today;

    const updated = await this.trips.updateWithVersion(
      trip.id,
      input.expectedVersion,
      update,
    );
    if (!updated) {
      throw versionConflict((await this.trips.findById(trip.id))?.version);
    }

    const days = await this.itinerary.findByTrip(trip.id);
    if (shift) {
      for (const day of days) {
        const date = addDays(input.today!, day.dayNumber - 1);
        await this.itinerary.updateDate(trip.id, day.dayId, date);
        day.date = date;
      }
    }

    await this.realtime?.emitTripEvent(trip.id, 'trip:updated', {
      tripId: trip.id,
      actorId: userId,
      version: updated.version,
    });
    return toTripResponse(updated, days, role);
  }

  async complete(trip: Trip, userId: string, input: TripLifecycleDto) {
    const role = this.requireEditor(trip, userId);
    this.requireVersion(trip, input.expectedVersion);

    if (trip.status !== TripStatus.Active) {
      throw new ApiError(
        409,
        'TRIP_STATUS_CONFLICT',
        'Only an active trip can be completed.',
      );
    }

    const updated = await this.trips.updateWithVersion(
      trip.id,
      input.expectedVersion,
      {
        status: TripStatus.Completed,
        completedAt: new Date(),
      },
    );
    if (!updated) {
      throw versionConflict((await this.trips.findById(trip.id))?.version);
    }

    await this.realtime?.emitTripEvent(trip.id, 'trip:updated', {
      tripId: trip.id,
      actorId: userId,
      version: updated.version,
    });
    return toTripResponse(
      updated,
      await this.itinerary.findByTrip(trip.id),
      role,
    );
  }

  async delete(
    trip: Trip,
    userId: string,
    expectedVersion: number,
  ): Promise<void> {
    if (trip.ownerId !== userId) {
      throw new ApiError(
        403,
        'TRIP_OWNER_REQUIRED',
        'Only the owner can delete this trip.',
      );
    }

    this.requireVersion(trip, expectedVersion);

    const deleted = await this.trips.deleteWithVersion(
      trip.id,
      userId,
      expectedVersion,
    );
    if (!deleted) {
      throw versionConflict((await this.trips.findById(trip.id))?.version);
    }

    await this.itinerary.deleteByTrip(trip.id);
    await this.memories.deleteByTrip(trip.id);
    await this.realtime?.emitTripEvent(trip.id, 'trip:updated', {
      tripId: trip.id,
      actorId: userId,
      deleted: true,
    });
  }

  private requireEditor(trip: Trip, userId: string): TripRole {
    const role = this.roleOf(trip, userId);
    if (role === TripRole.Member) {
      throw new ApiError(
        403,
        'TRIP_EDIT_FORBIDDEN',
        'Only the owner and editors can edit this trip.',
      );
    }
    return role;
  }

  private requireVersion(trip: Trip, expectedVersion: number): void {
    if (trip.version !== expectedVersion) {
      throw versionConflict(trip.version);
    }
  }

  private changesDetails(trip: Trip, input: UpdateTripDto): boolean {
    const nameChanged = input.name !== undefined && input.name !== trip.name;
    const startDateChanged =
      input.startDate !== undefined && input.startDate !== trip.startDate;
    const lengthChanged =
      input.numberOfDays !== undefined &&
      input.numberOfDays !== trip.numberOfDays;
    const destinationsChanged =
      input.destinations !== undefined &&
      (input.destinations.length !== trip.destinations.length ||
        input.destinations.some(
          (destination, index) =>
            destination.providerPlaceId !==
            trip.destinations[index]?.providerPlaceId,
        ));

    const approvalChanged =
      input.requireApproval !== undefined &&
      Boolean(input.requireApproval) !== Boolean(trip.requireApproval);

    return (
      nameChanged ||
      startDateChanged ||
      lengthChanged ||
      destinationsChanged ||
      approvalChanged
    );
  }

  private roleOf(trip: Trip, userId: string): TripRole {
    return this.trips.roleOf(trip, userId) ?? TripRole.Member;
  }

  private toDestination(destination: TripDestinationDto): TripDestination {
    return {
      provider: destination.provider ?? PlaceProvider.Google,
      providerPlaceId: destination.providerPlaceId,
      placeId: null,
    };
  }
}
