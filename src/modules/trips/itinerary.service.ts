import { Injectable, Optional } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { AddTripPlaceDto } from './dto/add-trip-place.dto';
import { TripPlaceFieldsDto } from './dto/trip-place-fields.dto';
import { UpdateTripPlaceDto } from './dto/update-trip-place.dto';
import {
  ItineraryDay,
  ItineraryDayDocument,
  ItineraryPlace,
} from './itinerary-day.schema';
import { ItineraryRevisionAction } from './itinerary-day-revision.schema';
import { ItineraryChangeRequestsRepository } from './itinerary-change-requests.repository';
import { ItineraryRevisionsRepository } from './itinerary-revisions.repository';
import { toDayResponse, toRevisionResponse } from './itinerary.mapper';
import { ItineraryRepository } from './itinerary.repository';
import { Trip } from './trip.schema';
import { assertPlaceTimes } from './trip-days.validator';

type PlaceWrite = TripPlaceFieldsDto;

type RevisionMeta = {
  action: ItineraryRevisionAction;
  actorId?: string;
  summary: string;
  details: Record<string, unknown> | null;
};

const DEFAULT_HISTORY_LIMIT = 10;
const MAX_HISTORY_LIMIT = 50;

@Injectable()
export class ItineraryService {
  constructor(
    private readonly itinerary: ItineraryRepository,
    @Optional() private readonly realtime?: RealtimeEventsService,
    @Optional() private readonly revisions?: ItineraryRevisionsRepository,
    @Optional() private readonly users?: UsersRepository,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional()
    private readonly changeRequests?: ItineraryChangeRequestsRepository,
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
    await this.revisions?.deleteByTrip(tripId);
    await this.changeRequests?.deleteByTrip(tripId);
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

  async addPlace(
    trip: Trip,
    dayId: string,
    input: AddTripPlaceDto,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    this.assertDirectWriteAllowed(trip, actorId);
    assertPlaceTimes(input);

    const day = await this.requireDay(trip.id, dayId);
    this.assertDayMutable(day);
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

    const stopLabel = created.name ?? 'Địa điểm mới';
    const timeSuffix = created.startTime
      ? ` (${created.startTime}${created.endTime ? `–${created.endTime}` : ''})`
      : '';

    return this.writeDay(day, places, input.expectedVersion, {
      action: ItineraryRevisionAction.PlaceAdded,
      actorId,
      summary: `Thêm điểm "${stopLabel}"${timeSuffix}`,
      details: {
        placeId: created.id,
        placeName: created.name,
        startTime: created.startTime,
        endTime: created.endTime,
      },
    });
  }

  async updatePlace(
    trip: Trip,
    dayId: string,
    placeId: string,
    input: UpdateTripPlaceDto,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    this.assertDirectWriteAllowed(trip, actorId);
    assertPlaceTimes(input);

    const day = await this.requireDay(trip.id, dayId);
    this.assertDayMutable(day);
    const places = this.plainPlaces(day);
    const index = places.findIndex((place) => place.id === placeId);

    if (index < 0) {
      throw new ApiError(404, 'PLACE_NOT_FOUND', 'The stop was not found.');
    }

    const before = places[index];
    const after = this.buildPlace(
      { ...input, id: placeId },
      day.dayId,
      before.position,
      before,
    );
    places[index] = after;

    const changedFields = this.describePlaceDiff(before, after);
    const stopLabel = after.name ?? before.name ?? 'Địa điểm';

    return this.writeDay(day, places, input.expectedVersion, {
      action: ItineraryRevisionAction.PlaceUpdated,
      actorId,
      summary:
        changedFields.length > 0
          ? `Cập nhật "${stopLabel}" (${changedFields.join(', ')})`
          : `Cập nhật "${stopLabel}"`,
      details: {
        placeId,
        placeName: after.name,
        changedFields,
        startTime: after.startTime,
        endTime: after.endTime,
      },
    });
  }

  async removePlace(
    trip: Trip,
    dayId: string,
    placeId: string,
    expectedVersion: number,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    this.assertDirectWriteAllowed(trip, actorId);

    const day = await this.requireDay(trip.id, dayId);
    this.assertDayMutable(day);
    const places = this.plainPlaces(day);
    const index = places.findIndex((place) => place.id === placeId);

    if (index < 0) {
      throw new ApiError(404, 'PLACE_NOT_FOUND', 'The stop was not found.');
    }

    const [removed] = places.splice(index, 1);
    places.forEach((place, position) => {
      place.position = position;
    });

    return this.writeDay(day, places, expectedVersion, {
      action: ItineraryRevisionAction.PlaceRemoved,
      actorId,
      summary: `Xoá điểm "${removed.name ?? 'Địa điểm'}"`,
      details: {
        placeId: removed.id,
        placeName: removed.name,
      },
    });
  }

  async reorder(
    trip: Trip,
    dayId: string,
    placeIds: string[],
    expectedVersion: number,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    this.assertDirectWriteAllowed(trip, actorId);

    const day = await this.requireDay(trip.id, dayId);
    this.assertDayMutable(day);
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

    return this.writeDay(day, ordered, expectedVersion, {
      action: ItineraryRevisionAction.PlacesReordered,
      actorId,
      summary: `Sắp xếp lại thứ tự ${ordered.length} điểm dừng`,
      details: {
        placeCount: ordered.length,
        placeIds,
      },
    });
  }

  async finalizeDay(
    trip: Trip,
    dayId: string,
    expectedVersion: number,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    const day = await this.requireDay(trip.id, dayId);
    if (day.isFinalized) {
      throw new ApiError(
        409,
        'DAY_ALREADY_FINALIZED',
        'This itinerary day is already finalized.',
        undefined,
        day.version,
      );
    }

    const actorName = await this.resolveActorName(actorId);
    const updated = await this.itinerary.setFinalized(
      day.tripId,
      day.dayId,
      expectedVersion,
      {
        isFinalized: true,
        finalizedAt: new Date(),
        finalizedBy: actorId ?? null,
        finalizedByName: actorName,
      },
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

    await this.recordRevision(updated, this.plainPlaces(updated), {
      action: ItineraryRevisionAction.DayFinalized,
      actorId,
      summary: `Chốt lịch trình Ngày ${updated.dayNumber}`,
      details: { placeCount: updated.places.length },
    });

    await this.realtime?.emitTripEvent(day.tripId, 'itinerary:updated', {
      tripId: day.tripId,
      dayId: day.dayId,
      version: updated.version,
    });

    if (actorId && this.notifications) {
      const recipients = new Set<string>([
        trip.ownerId,
        ...(trip.members ?? []).map((member) => member.userId),
      ]);
      for (const recipientId of recipients) {
        await this.notifications.dispatch({
          recipientId,
          actorId,
          kind: NotificationKind.ItineraryDayFinalized,
          tripId: trip.id,
          title: `${trip.name} — Ngày ${updated.dayNumber}`,
          dedupeKey: `day-finalize:${day.dayId}:v${updated.version}`,
        });
      }
    }

    return toDayResponse(updated);
  }

  async unfinalizeDay(
    trip: Trip,
    dayId: string,
    expectedVersion: number,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    const day = await this.requireDay(trip.id, dayId);
    if (!day.isFinalized) {
      throw new ApiError(
        409,
        'DAY_NOT_FINALIZED',
        'This itinerary day is not finalized.',
        undefined,
        day.version,
      );
    }

    const updated = await this.itinerary.setFinalized(
      day.tripId,
      day.dayId,
      expectedVersion,
      {
        isFinalized: false,
        finalizedAt: null,
        finalizedBy: null,
        finalizedByName: null,
      },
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

    await this.recordRevision(updated, this.plainPlaces(updated), {
      action: ItineraryRevisionAction.DayUnfinalized,
      actorId,
      summary: `Mở khoá chỉnh sửa Ngày ${updated.dayNumber}`,
      details: null,
    });

    await this.realtime?.emitTripEvent(day.tripId, 'itinerary:updated', {
      tripId: day.tripId,
      dayId: day.dayId,
      version: updated.version,
    });

    return toDayResponse(updated);
  }

  async history(
    trip: Trip,
    dayId: string,
    page = 1,
    limit = DEFAULT_HISTORY_LIMIT,
  ) {
    await this.requireDay(trip.id, dayId);
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.min(
      MAX_HISTORY_LIMIT,
      Math.max(1, Math.floor(limit)),
    );

    if (!this.revisions) {
      return {
        items: [],
        page: safePage,
        limit: safeLimit,
        total: 0,
        totalPages: 1,
      };
    }

    const { items, total } = await this.revisions.findPage(
      trip.id,
      dayId,
      safePage,
      safeLimit,
    );
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));

    return {
      items: items.map((entry) => toRevisionResponse(entry)),
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    };
  }

  async restoreRevision(
    trip: Trip,
    dayId: string,
    targetVersion: number,
    expectedVersion: number,
    actorId?: string,
  ) {
    this.assertEditable(trip);
    this.assertDirectWriteAllowed(trip, actorId);
    const day = await this.requireDay(trip.id, dayId);
    this.assertDayMutable(day);

    const revision = await this.revisions?.findByVersion(
      trip.id,
      dayId,
      targetVersion,
    );
    if (!revision) {
      throw new ApiError(
        404,
        'REVISION_NOT_FOUND',
        'The requested revision was not found.',
      );
    }

    const now = new Date();
    const restoredPlaces: ItineraryPlace[] = (
      revision.snapshotPlaces ?? []
    ).map((entry, position) => {
      const raw =
        typeof (entry as { toObject?: () => ItineraryPlace }).toObject ===
        'function'
          ? (entry as unknown as { toObject: () => ItineraryPlace }).toObject()
          : { ...entry };
      return {
        ...raw,
        dayId: day.dayId,
        position,
        updatedAt: now,
      };
    });

    return this.writeDay(day, restoredPlaces, expectedVersion, {
      action: ItineraryRevisionAction.DayRestored,
      actorId,
      summary: `Khôi phục lịch trình từ phiên bản v${targetVersion} (${restoredPlaces.length} điểm)`,
      details: {
        restoredFromVersion: targetVersion,
        placeCount: restoredPlaces.length,
      },
    });
  }

  private async writeDay(
    day: ItineraryDayDocument,
    places: ItineraryPlace[],
    expectedVersion: number,
    revisionMeta?: RevisionMeta,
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

    if (revisionMeta) {
      await this.recordRevision(updated, places, revisionMeta);
    }

    await this.realtime?.emitTripEvent(day.tripId, 'itinerary:updated', {
      tripId: day.tripId,
      dayId: day.dayId,
      version: updated.version,
    });

    return toDayResponse(updated);
  }

  private async recordRevision(
    day: ItineraryDayDocument,
    snapshotPlaces: ItineraryPlace[],
    meta: RevisionMeta,
  ): Promise<void> {
    if (!this.revisions) {
      return;
    }
    const actorName = await this.resolveActorName(meta.actorId);
    await this.revisions.create({
      tripId: day.tripId,
      dayId: day.dayId,
      version: day.version,
      action: meta.action,
      actorId: meta.actorId ?? null,
      actorName,
      summary: meta.summary,
      details: meta.details,
      snapshotPlaces: snapshotPlaces.map((entry) => ({ ...entry })),
    });
  }

  private async resolveActorName(actorId?: string): Promise<string> {
    if (!actorId || !this.users || !isValidObjectId(actorId)) {
      return 'Thành viên';
    }
    const user = await this.users.findById(actorId);
    return displayNameOf(user);
  }

  private assertDirectWriteAllowed(trip: Trip, actorId?: string): void {
    if (trip.requireApproval && actorId && trip.ownerId !== actorId) {
      throw new ApiError(
        403,
        'APPROVAL_REQUIRED',
        'This trip requires owner approval. Submit a change proposal instead.',
      );
    }
  }

  private assertDayMutable(day: ItineraryDayDocument): void {
    if (day.isFinalized) {
      throw new ApiError(
        403,
        'DAY_FINALIZED',
        'This itinerary day has been finalized. Unlock it before editing.',
        undefined,
        day.version,
      );
    }
  }

  private describePlaceDiff(
    before: ItineraryPlace,
    after: ItineraryPlace,
  ): string[] {
    const changes: string[] = [];
    if (before.name !== after.name) {
      changes.push('tên');
    }
    if (
      before.startTime !== after.startTime ||
      before.endTime !== after.endTime
    ) {
      changes.push(
        after.startTime
          ? `giờ ${after.startTime}${after.endTime ? `–${after.endTime}` : ''}`
          : 'xoá giờ',
      );
    }
    if (before.activity !== after.activity) {
      changes.push('hoạt động');
    }
    if (before.note !== after.note) {
      changes.push('ghi chú');
    }
    return changes;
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
