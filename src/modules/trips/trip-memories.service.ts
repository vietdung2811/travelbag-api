import { Injectable, Optional } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { MemoryKind } from '../../shared/enums/memory-kind.enum';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { UserDocument } from '../users/user.schema';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { MediaService, PhotoResponse } from '../media/media.service';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { PlacesService } from '../places/places.service';
import {
  MemoryAuthorResponseDto,
  MemoryReactorsResponseDto,
  MemoryReactionResponseDto,
  MemoryReactorResponseDto,
  MemoryResponseDto,
} from './dto/memory-response.dto';
import {
  MemoriesListQueryDto,
  MemoryRequestDto,
  MemorySortOption,
  UpdateMemoryDto,
} from './dto/memory.dto';
import { ItineraryRepository } from './itinerary.repository';
import { Trip } from './trip.schema';
import { MemoryReaction, TripMemoryDocument } from './trip-memory.schema';
import { TripMemoriesRepository } from './trip-memories.repository';

const MEMORY_ID_PATTERN = /^[a-zA-Z0-9_-]{8,100}$/;
const SUPPORTED_REACTIONS = ['❤️', '😂', '😍'];
const ON_SITE_RADIUS_METERS = 150;
const MAX_MEMORIES = 1000;
const MAX_REACTOR_PAGE = 50;

const toRadians = (value: number): number => (value * Math.PI) / 180;

const distanceMeters = (
  latitude: number,
  longitude: number,
  otherLatitude: number,
  otherLongitude: number,
): number => {
  const latitudeDelta = toRadians(otherLatitude - latitude);
  const longitudeDelta = toRadians(otherLongitude - longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(latitude)) *
      Math.cos(toRadians(otherLatitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
};

const validLocation = (
  latitude: number,
  longitude: number,
  accuracy: number | null | undefined,
): boolean =>
  Number.isFinite(latitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  Number.isFinite(longitude) &&
  longitude >= -180 &&
  longitude <= 180 &&
  (accuracy === null ||
    accuracy === undefined ||
    (Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 10_000));

@Injectable()
export class TripMemoriesService {
  constructor(
    private readonly memories: TripMemoriesRepository,
    private readonly itinerary: ItineraryRepository,
    private readonly users: UsersRepository,
    private readonly media: MediaService,
    private readonly places: PlacesService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly realtime?: RealtimeEventsService,
  ) {}

  async list(
    trip: Trip,
    userId: string,
    query?: MemoriesListQueryDto,
  ): Promise<MemoryResponseDto[]> {
    const rawMemories = await this.memories.listByTrip(trip.id);
    const collectionFilter = query?.collectionId?.trim() || null;
    const authorFilter = query?.authorId?.trim() || null;
    const memories = rawMemories.filter((entry) => {
      if (
        collectionFilter &&
        (entry.collectionId ?? null) !== collectionFilter
      ) {
        return false;
      }
      if (authorFilter && entry.authorId !== authorFilter) {
        return false;
      }
      return true;
    });

    const authors = new Map<string, UserDocument>();

    for (const authorId of new Set(memories.map((memory) => memory.authorId))) {
      const author = await this.findUser(authorId);
      if (author) {
        authors.set(authorId, author);
      }
    }

    const avatars = new Map<string, PhotoResponse | null>();
    for (const [authorId, author] of authors) {
      avatars.set(authorId, await this.avatarOf(author));
    }

    const views = memories.map((memory) =>
      this.view(
        trip,
        memory,
        userId,
        authors.get(memory.authorId) ?? null,
        avatars.get(memory.authorId) ?? null,
      ),
    );

    return this.sortViews(views, query?.sort ?? 'newest');
  }

  async add(
    trip: Trip,
    userId: string,
    input: MemoryRequestDto,
  ): Promise<MemoryResponseDto> {
    const kind = input.kind as MemoryKind;
    const stopId = input.stopId?.trim() || null;
    const text = input.text?.trim() || null;
    const collectionId = input.collectionId?.trim() || null;
    const collectionTitle = input.collectionTitle?.trim() || null;
    const photoId = input.photoId?.trim() || null;
    const place = input.place ?? null;
    const location = input.location ?? null;

    if (
      !MEMORY_ID_PATTERN.test(input.id) ||
      !Object.values(MemoryKind).includes(kind) ||
      (input.text?.length ?? 0) > 2000 ||
      (collectionId?.length ?? 0) > 120 ||
      (collectionTitle?.length ?? 0) > 200
    ) {
      throw new ApiError(
        400,
        'INVALID_MEMORY',
        'Choose a valid memory type and keep text under 2,000 characters.',
      );
    }

    if (
      (kind === MemoryKind.Photo && !photoId) ||
      (kind === MemoryKind.Note && photoId !== null) ||
      (kind === MemoryKind.Note && !text) ||
      (kind === MemoryKind.Checkin && !stopId && !place && !location)
    ) {
      throw new ApiError(
        400,
        'INVALID_MEMORY',
        'Photos need an image, check-ins need a place, and notes need text.',
      );
    }

    if (
      place !== null &&
      (stopId !== null ||
        !place.providerPlaceId?.trim() ||
        place.providerPlaceId.length > 2048)
    ) {
      throw new ApiError(
        400,
        'INVALID_MEMORY',
        'Choose either an itinerary stop or a nearby place.',
      );
    }

    if (
      location !== null &&
      !validLocation(
        location.latitude,
        location.longitude,
        location.accuracyMeters,
      )
    ) {
      throw new ApiError(
        400,
        'INVALID_LOCATION',
        'Your location could not be read. Try again or remove the location.',
      );
    }

    const providerPlaceId =
      place === null ? null : place.providerPlaceId.trim();

    const cachedPlace =
      providerPlaceId === null
        ? null
        : await this.places.findCached(providerPlaceId);
    if (providerPlaceId !== null && !cachedPlace) {
      throw new ApiError(
        400,
        'PLACE_UNAVAILABLE',
        'Choose a place from the nearby search results.',
      );
    }

    const duplicate = await this.memories.findOne(trip.id, input.id);
    if (duplicate) {
      if (
        !this.sameContent(
          duplicate,
          userId,
          kind,
          stopId,
          text,
          photoId,
          providerPlaceId,
          location?.latitude ?? null,
          location?.longitude ?? null,
        )
      ) {
        throw new ApiError(
          409,
          'MEMORY_ID_CONFLICT',
          'This memory ID was already used. Start a new memory.',
        );
      }
      const author = await this.findUser(userId);
      return this.view(
        trip,
        duplicate,
        userId,
        author,
        await this.avatarOf(author),
      );
    }

    if (kind === MemoryKind.Checkin && photoId === null && stopId !== null) {
      const visit = await this.memories.findQuickCheckin(
        trip.id,
        userId,
        stopId,
      );
      if (visit) {
        const author = await this.findUser(userId);
        return this.view(
          trip,
          visit,
          userId,
          author,
          await this.avatarOf(author),
        );
      }
    }

    const days =
      stopId === null ? [] : await this.itinerary.findByTrip(trip.id);
    const day = days.find((entry) =>
      entry.places.some((stop) => stop.id === stopId),
    );
    const stop = day?.places.find((entry) => entry.id === stopId) ?? null;
    if (stopId !== null && !stop) {
      throw new ApiError(
        409,
        'STOP_UNAVAILABLE',
        'This stop was removed. Choose another stop or a general trip memory.',
      );
    }

    if ((await this.memories.countByTrip(trip.id)) >= MAX_MEMORIES) {
      throw new ApiError(
        400,
        'ALBUM_FULL',
        'This trip has reached its 1,000-memory limit.',
      );
    }

    if (photoId !== null) {
      await this.media.read(userId, photoId);
    }

    const author = await this.findUser(userId);
    const stopCoordinates =
      stop?.latitude !== null &&
      stop?.latitude !== undefined &&
      stop.longitude !== null &&
      stop.longitude !== undefined
        ? { latitude: stop.latitude, longitude: stop.longitude }
        : cachedPlace?.latitude !== null &&
            cachedPlace?.latitude !== undefined &&
            cachedPlace.longitude !== null &&
            cachedPlace.longitude !== undefined
          ? { latitude: cachedPlace.latitude, longitude: cachedPlace.longitude }
          : null;

    const onSite =
      location !== null && stopCoordinates !== null
        ? distanceMeters(
            location.latitude,
            location.longitude,
            stopCoordinates.latitude,
            stopCoordinates.longitude,
          ) <= Math.max(ON_SITE_RADIUS_METERS, location.accuracyMeters ?? 0)
        : null;

    const created = await this.memories.create({
      id: input.id,
      tripId: trip.id,
      authorId: userId,
      authorName: displayNameOf(author),
      kind,
      stopId,
      stopName: stop
        ? (stop.name ?? 'Itinerary stop')
        : cachedPlace
          ? cachedPlace.name
          : null,
      stopProviderId:
        stop && stop.provider === PlaceProvider.Google
          ? stop.providerPlaceId
          : providerPlaceId,
      stopPlaceId:
        stop && stop.provider === PlaceProvider.Google ? stop.placeId : null,
      dayDate: day?.date ?? null,
      text,
      collectionId,
      collectionTitle,
      photoId,
      captureLatitude: location?.latitude ?? null,
      captureLongitude: location?.longitude ?? null,
      captureAccuracy: location?.accuracyMeters ?? null,
      onSite,
    });

    if (!created) {
      const raced = await this.memories.findOne(trip.id, input.id);
      if (
        raced &&
        this.sameContent(
          raced,
          userId,
          kind,
          stopId,
          text,
          photoId,
          providerPlaceId,
          location?.latitude ?? null,
          location?.longitude ?? null,
        )
      ) {
        return this.view(
          trip,
          raced,
          userId,
          author,
          await this.avatarOf(author),
        );
      }
      throw new ApiError(
        409,
        'MEMORY_ID_CONFLICT',
        'This memory ID was already used. Start a new memory.',
      );
    }

    await this.realtime?.emitTripEvent(trip.id, 'memory:updated', {
      tripId: trip.id,
      memoryId: created.id,
      actorId: userId,
    });

    if (kind === MemoryKind.Photo) {
      const recipients = new Set<string>([
        trip.ownerId,
        ...(trip.members ?? []).map((member) => member.userId),
      ]);
      const albumTitle = collectionTitle
        ? `${collectionTitle} (${trip.name})`
        : trip.name;
      const dedupeKey = collectionId
        ? `photo-col:${collectionId}:${userId}`
        : `photo:${created.id}`;
      for (const recipientId of recipients) {
        await this.notifications.dispatch({
          recipientId,
          actorId: userId,
          kind: NotificationKind.TripPhotoAdded,
          tripId: trip.id,
          title: albumTitle,
          dedupeKey,
        });
      }
    }

    return this.view(
      trip,
      created,
      userId,
      author,
      await this.avatarOf(author),
    );
  }

  async author(trip: Trip, memoryId: string): Promise<MemoryAuthorResponseDto> {
    const memory = await this.required(trip, memoryId);
    const author = await this.findUser(memory.authorId);
    const avatar = await this.avatarOf(author);

    return {
      authorName: author ? displayNameOf(author) : memory.authorName,
      avatarUrl: avatar ? (avatar.thumbnailUrl ?? avatar.url) : null,
      expiresAt: avatar?.expiresAt ?? null,
    };
  }

  async photo(trip: Trip, memoryId: string): Promise<PhotoResponse> {
    const memory = await this.required(trip, memoryId);
    if (memory.photoId === null) {
      throw new ApiError(
        404,
        'MEMORY_NOT_FOUND',
        'This photo is no longer in the album.',
      );
    }
    return this.media.read(memory.authorId, memory.photoId);
  }

  async react(
    trip: Trip,
    userId: string,
    memoryId: string,
    emoji: string | null,
  ): Promise<MemoryReactionResponseDto[]> {
    if (emoji !== null && !SUPPORTED_REACTIONS.includes(emoji)) {
      throw new ApiError(
        400,
        'INVALID_REACTION',
        'Choose a supported reaction.',
      );
    }

    const target = await this.required(trip, memoryId);
    await this.memories.setReaction(trip.id, memoryId, userId, emoji);
    if (emoji !== null) {
      await this.notifications.dispatch({
        recipientId: target.authorId,
        actorId: userId,
        kind: NotificationKind.MemoryReaction,
        tripId: trip.id,
        title: trip.name,
        dedupeKey: memoryId,
      });
    }
    const updated = await this.memories.findOne(trip.id, memoryId);
    await this.realtime?.emitTripEvent(trip.id, 'memory:updated', {
      tripId: trip.id,
      memoryId,
      actorId: userId,
    });

    return this.reactions(updated?.reactions ?? [], userId);
  }

  async reactors(
    trip: Trip,
    userId: string,
    memoryId: string,
    emoji: string | undefined,
    cursor: string | undefined,
  ): Promise<MemoryReactorsResponseDto> {
    const filter = emoji ?? null;
    if (
      (filter !== null && !SUPPORTED_REACTIONS.includes(filter)) ||
      (cursor?.length ?? 0) > 128
    ) {
      throw new ApiError(
        400,
        'INVALID_REACTION_FILTER',
        'Choose a supported reaction filter.',
      );
    }

    const memory = await this.required(trip, memoryId);
    const page = memory.reactions
      .filter(
        (reaction) =>
          (filter === null || reaction.emoji === filter) &&
          (cursor === undefined || reaction.userId > cursor),
      )
      .sort((left, right) =>
        left.userId < right.userId ? -1 : left.userId > right.userId ? 1 : 0,
      )
      .slice(0, MAX_REACTOR_PAGE + 1);

    const items: MemoryReactorResponseDto[] = [];
    for (const reaction of page.slice(0, MAX_REACTOR_PAGE)) {
      const author = await this.findUser(reaction.userId);
      const avatar = await this.avatarOf(author);
      items.push({
        userId: reaction.userId,
        name: author ? displayNameOf(author) : 'Former traveler',
        emoji: reaction.emoji,
        isYou: reaction.userId === userId,
        isMember: this.isMember(trip, reaction.userId),
        avatarUrl: avatar ? (avatar.thumbnailUrl ?? avatar.url) : null,
      });
    }

    return {
      items,
      reactions: this.reactions(memory.reactions, userId),
      nextCursor:
        page.length > MAX_REACTOR_PAGE
          ? (items[items.length - 1]?.userId ?? null)
          : null,
    };
  }

  async update(
    trip: Trip,
    userId: string,
    memoryId: string,
    input: UpdateMemoryDto,
  ): Promise<MemoryResponseDto> {
    const existing = await this.required(trip, memoryId);
    if (existing.authorId !== userId && trip.ownerId !== userId) {
      throw new ApiError(
        403,
        'MEMORY_EDIT_FORBIDDEN',
        'You can only edit your own memories.',
      );
    }

    const patch: {
      text?: string | null;
      collectionId?: string | null;
      collectionTitle?: string | null;
    } = {};

    if (input.text !== undefined) {
      const normalized = input.text === null ? null : input.text.trim() || null;
      if (normalized && normalized.length > 2000) {
        throw new ApiError(
          400,
          'INVALID_MEMORY',
          'Keep memory text under 2,000 characters.',
        );
      }
      if (existing.kind === MemoryKind.Note && !normalized) {
        throw new ApiError(400, 'INVALID_MEMORY', 'Notes need non-empty text.');
      }
      patch.text = normalized;
    }

    if (input.collectionId !== undefined) {
      patch.collectionId =
        input.collectionId === null ? null : input.collectionId.trim() || null;
    }

    if (input.collectionTitle !== undefined) {
      patch.collectionTitle =
        input.collectionTitle === null
          ? null
          : input.collectionTitle.trim() || null;
    }

    const updated =
      Object.keys(patch).length > 0
        ? await this.memories.updateOne(trip.id, memoryId, patch)
        : existing;

    const target = updated ?? existing;
    await this.realtime?.emitTripEvent(trip.id, 'memory:updated', {
      tripId: trip.id,
      memoryId,
      actorId: userId,
    });

    const author = await this.findUser(target.authorId);
    return this.view(trip, target, userId, author, await this.avatarOf(author));
  }

  async remove(trip: Trip, userId: string, memoryId: string): Promise<void> {
    const memory = await this.memories.findOne(trip.id, memoryId);
    if (!memory) {
      return;
    }
    if (memory.authorId !== userId && trip.ownerId !== userId) {
      throw new ApiError(
        403,
        'MEMORY_DELETE_FORBIDDEN',
        'You can only remove your own memories.',
      );
    }
    await this.memories.deleteOne(trip.id, memoryId);
    await this.realtime?.emitTripEvent(trip.id, 'memory:updated', {
      tripId: trip.id,
      memoryId,
      actorId: userId,
    });
  }

  private async required(
    trip: Trip,
    memoryId: string,
  ): Promise<TripMemoryDocument> {
    const memory = await this.memories.findOne(trip.id, memoryId);
    if (!memory) {
      throw new ApiError(
        404,
        'MEMORY_NOT_FOUND',
        'This memory is no longer available.',
      );
    }
    return memory;
  }

  private async findUser(id: string): Promise<UserDocument | null> {
    return isValidObjectId(id) ? this.users.findById(id) : null;
  }

  private async avatarOf(
    user: UserDocument | null,
  ): Promise<PhotoResponse | null> {
    if (!user?.avatarPhotoId) {
      return null;
    }
    return this.media.optional(user._id.toString(), user.avatarPhotoId);
  }

  private sameContent(
    memory: TripMemoryDocument,
    userId: string,
    kind: MemoryKind,
    stopId: string | null,
    text: string | null,
    photoId: string | null,
    providerPlaceId: string | null,
    latitude: number | null,
    longitude: number | null,
  ): boolean {
    return (
      memory.authorId === userId &&
      memory.kind === kind &&
      (memory.stopId ?? null) === stopId &&
      (memory.text ?? null) === text &&
      (memory.photoId ?? null) === photoId &&
      (memory.stopProviderId ?? null) === providerPlaceId &&
      (memory.captureLatitude ?? null) === latitude &&
      (memory.captureLongitude ?? null) === longitude
    );
  }

  private view(
    trip: Trip,
    memory: TripMemoryDocument,
    userId: string,
    author: UserDocument | null,
    avatar: PhotoResponse | null,
  ): MemoryResponseDto {
    const coordinatesOnly =
      memory.stopId === null &&
      memory.stopProviderId === null &&
      memory.captureLatitude !== null;

    return {
      id: memory.id,
      tripId: memory.tripId,
      authorId: memory.authorId,
      authorName: author ? displayNameOf(author) : memory.authorName,
      isYou: memory.authorId === userId,
      canEdit: memory.authorId === userId || trip.ownerId === userId,
      canDelete: memory.authorId === userId || trip.ownerId === userId,
      kind: memory.kind,
      stopId: memory.stopId ?? null,
      stopName: memory.stopName ?? null,
      dayDate: memory.dayDate ?? null,
      text: memory.text ?? null,
      collectionId: memory.collectionId ?? null,
      collectionTitle: memory.collectionTitle ?? null,
      hasPhoto: memory.photoId !== null,
      createdAt: memory.createdAt ?? new Date(),
      googlePlace: memory.stopProviderId !== null,
      reactions: this.reactions(memory.reactions, userId),
      authorAvatarUrl: avatar ? (avatar.thumbnailUrl ?? avatar.url) : null,
      authorAvatarExpiresAt: avatar?.expiresAt ?? null,
      onSite: memory.onSite === true,
      latitude: coordinatesOnly ? memory.captureLatitude : null,
      longitude: coordinatesOnly ? memory.captureLongitude : null,
    };
  }

  private sortViews(
    views: MemoryResponseDto[],
    sort: MemorySortOption,
  ): MemoryResponseDto[] {
    const timeOf = (entry: MemoryResponseDto) =>
      new Date(entry.createdAt).getTime();
    const reactionCountOf = (entry: MemoryResponseDto) =>
      entry.reactions.reduce((sum, item) => sum + item.count, 0);

    return [...views].sort((left, right) => {
      switch (sort) {
        case 'oldest':
          return timeOf(left) - timeOf(right);
        case 'author_asc': {
          const cmp = left.authorName.localeCompare(right.authorName, 'vi');
          return cmp !== 0 ? cmp : timeOf(right) - timeOf(left);
        }
        case 'author_desc': {
          const cmp = right.authorName.localeCompare(left.authorName, 'vi');
          return cmp !== 0 ? cmp : timeOf(right) - timeOf(left);
        }
        case 'most_reacted': {
          const diff = reactionCountOf(right) - reactionCountOf(left);
          return diff !== 0 ? diff : timeOf(right) - timeOf(left);
        }
        case 'by_stop': {
          const leftStop = left.stopName ?? '\uffff';
          const rightStop = right.stopName ?? '\uffff';
          const cmp = leftStop.localeCompare(rightStop, 'vi');
          return cmp !== 0 ? cmp : timeOf(right) - timeOf(left);
        }
        case 'newest':
        default:
          return timeOf(right) - timeOf(left);
      }
    });
  }

  private reactions(
    reactions: MemoryReaction[],
    userId: string,
  ): MemoryReactionResponseDto[] {
    const grouped = new Map<string, { count: number; isYou: boolean }>();
    for (const reaction of reactions) {
      const current = grouped.get(reaction.emoji) ?? {
        count: 0,
        isYou: false,
      };
      current.count += 1;
      current.isYou = current.isYou || reaction.userId === userId;
      grouped.set(reaction.emoji, current);
    }
    return [...grouped.entries()].map(([emoji, value]) => ({
      emoji,
      count: value.count,
      isYou: value.isYou,
    }));
  }

  private isMember(trip: Trip, userId: string): boolean {
    return (
      trip.ownerId === userId ||
      trip.members.some((member) => member.userId === userId)
    );
  }
}
