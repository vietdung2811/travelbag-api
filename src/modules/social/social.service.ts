import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isValidObjectId, Types } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { MemoryKind } from '../../shared/enums/memory-kind.enum';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { MediaService, PhotoResponse } from '../media/media.service';
import { MediaStatus } from '../media/media.schema';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { GooglePlaceCacheDocument } from '../places/google-place-cache.schema';
import { PlacesRepository } from '../places/places.repository';
import { ItineraryRepository } from '../trips/itinerary.repository';
import { TripMemoriesRepository } from '../trips/trip-memories.repository';
import { TripsRepository } from '../trips/trips.repository';
import { UserDocument } from '../users/user.schema';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import {
  BEHAVIOR_EVENT_TYPES,
  BehaviorEventsPublisher,
} from './behavior-events.publisher';
import { CommentDto, EditCaptionDto, PublishPostDto } from './dto/social.dto';
import {
  FeedResponseDto,
  PostAuthorResponseDto,
  PostResponseDto,
} from './dto/social-response.dto';
import {
  SocialDay,
  SocialPhotoMetadata,
  SocialPost,
} from './social-post.schema';
import { SocialSafetyRepository } from './social-safety.repository';
import { SocialPostMutation, SocialRepository } from './social.repository';

const ID_PATTERN = /^[a-zA-Z0-9_-]{8,100}$/;
const FEED_PAGE_SIZE = 12;
const MAX_REACTIONS = 10_000;
const MAX_COMMENTS = 500;
const MAX_RETRIES = 4;

const sameStrings = (left: string[], right: string[]): boolean =>
  left.length === right.length &&
  left.every((value, index) => value === right[index]);

@Injectable()
export class SocialService {
  constructor(
    private readonly posts: SocialRepository,
    private readonly safety: SocialSafetyRepository,
    private readonly trips: TripsRepository,
    private readonly itinerary: ItineraryRepository,
    private readonly memories: TripMemoriesRepository,
    private readonly users: UsersRepository,
    private readonly media: MediaService,
    private readonly places: PlacesRepository,
    private readonly notifications: NotificationsService,
    private readonly events: BehaviorEventsPublisher,
  ) {}

  async feed(
    viewerId: string,
    filter = 'recent',
    cursor?: string,
    authorId?: string,
  ): Promise<FeedResponseDto> {
    const cleanCursor = cursor?.trim() || null;
    if (
      (filter !== 'recent' && filter !== 'saved' && filter !== 'mine') ||
      (cleanCursor !== null && !isValidObjectId(cleanCursor))
    ) {
      throw new ApiError(
        400,
        'INVALID_FEED',
        'Choose a valid feed or refresh the page.',
      );
    }

    if (authorId !== undefined) {
      const author = isValidObjectId(authorId)
        ? await this.users.findById(authorId)
        : null;
      if (!author) {
        throw new ApiError(404, 'USER_NOT_FOUND', 'Account not found.');
      }
    }

    const blocked = await this.safety.blockedAuthorIds(viewerId);
    const page = await this.posts.list(
      authorId ?? viewerId,
      authorId ? 'mine' : filter,
      cleanCursor,
      FEED_PAGE_SIZE + 1,
      blocked,
    );

    const visible = page.slice(0, FEED_PAGE_SIZE);
    const items = await this.hydrateList(visible, viewerId);
    const nextCursor =
      page.length > FEED_PAGE_SIZE ? visible[FEED_PAGE_SIZE - 1].order : null;

    return { items, nextCursor };
  }

  async getFeedPosts(
    userId: string,
    postIds: string[],
  ): Promise<PostResponseDto[]> {
    if (!Array.isArray(postIds) || postIds.length < 1 || postIds.length > 100) {
      throw new ApiError(
        400,
        'INVALID_POST_IDS',
        'Request between 1 and 100 post IDs.',
      );
    }

    for (const id of postIds) {
      this.validateId(id);
    }

    const uniqueIds = [...new Set(postIds)];
    const blocked = await this.safety.blockedAuthorIds(userId);
    const found = await this.posts.getFeedPosts(uniqueIds, blocked);
    const byId = new Map(found.map((post) => [post.id, post]));
    const ordered = uniqueIds
      .map((id) => byId.get(id))
      .filter((post): post is NonNullable<typeof post> => post !== undefined);

    return this.hydrateList(ordered, userId);
  }

  async get(userId: string, id: string): Promise<PostResponseDto> {
    const post = await this.required(id);
    return this.toResponse(post, userId, true);
  }

  async author(id: string): Promise<PostAuthorResponseDto> {
    const post = await this.required(id);
    const user = isValidObjectId(post.authorId)
      ? await this.users.findById(post.authorId)
      : null;
    return this.resolveAuthor(user, post.authorName);
  }

  async publish(
    userId: string,
    input: PublishPostDto,
  ): Promise<PostResponseDto> {
    this.validateId(input.id);
    const caption = this.validateCaption(input.caption);

    if (
      !Array.isArray(input.memoryIds) ||
      input.memoryIds.length < 1 ||
      input.memoryIds.length > 1000 ||
      new Set(input.memoryIds).size !== input.memoryIds.length
    ) {
      throw new ApiError(
        400,
        'INVALID_PHOTOS',
        'Select at least one photo, up to the full 1,000-memory album.',
      );
    }

    const existing = await this.posts.findById(input.id);
    if (existing) {
      if (
        !existing.published ||
        existing.authorId !== userId ||
        existing.sourceTripId !== input.tripId ||
        existing.caption !== caption ||
        !sameStrings(existing.selectedMemoryIds, input.memoryIds)
      ) {
        throw new ApiError(
          409,
          'POST_ID_CONFLICT',
          'This publishing request was already used. Start a new post.',
        );
      }
      return this.toResponse(existing, userId, true);
    }

    const trip = await this.trips.findVisible(userId, input.tripId);
    if (!trip) {
      throw new ApiError(404, 'TRIP_NOT_FOUND', 'Trip not found.');
    }

    const [tripMemories, tripDays] = await Promise.all([
      this.memories.listByTrip(trip.id),
      this.itinerary.findByTrip(trip.id),
    ]);

    const memoryById = new Map(
      tripMemories.map((memory) => [memory.id, memory]),
    );
    const selected = input.memoryIds.map((memoryId) => {
      const memory = memoryById.get(memoryId);
      if (
        !memory ||
        (memory.kind !== MemoryKind.Photo &&
          memory.kind !== MemoryKind.Checkin) ||
        !memory.photoId
      ) {
        throw new ApiError(
          400,
          'PHOTO_NOT_IN_TRIP',
          "Choose photos from this trip's shared album.",
        );
      }
      return memory;
    });

    if (
      trip.ownerId !== userId &&
      selected.some((memory) => memory.authorId !== userId)
    ) {
      throw new ApiError(
        403,
        'PUBLISH_OWN_PHOTOS_ONLY',
        'You can only publish photos you took. The trip owner can share the whole group album.',
      );
    }

    await Promise.all(
      selected.map(async (memory) => {
        const photo = await this.media.read(memory.authorId, memory.photoId!);
        if (photo.processingStatus !== MediaStatus.Ready) {
          throw new ApiError(
            409,
            'MEDIA_NOT_READY',
            'Wait until every selected photo is ready.',
          );
        }
      }),
    );

    const stopIndex = new Map<
      string,
      {
        dayNumber: number;
        position: number;
        providerPlaceId: string | null;
        placeId: string | null;
      }
    >();
    for (const day of tripDays) {
      for (const stop of day.places) {
        stopIndex.set(stop.id, {
          dayNumber: day.dayNumber,
          position: stop.position,
          providerPlaceId: stop.providerPlaceId ?? null,
          placeId: stop.placeId ?? null,
        });
      }
    }

    const photos: SocialPhotoMetadata[] = selected.map((memory, index) => {
      const stop = memory.stopId ? stopIndex.get(memory.stopId) : undefined;
      const stopPlaceId =
        memory.stopPlaceId ??
        (memory.stopProviderId &&
        stop?.providerPlaceId === memory.stopProviderId
          ? stop.placeId
          : null);
      return {
        index,
        authorName: memory.authorName,
        caption: memory.text ?? null,
        sharedAt: memory.createdAt ?? new Date(),
        stopId: memory.stopId ?? null,
        stopName: memory.stopProviderId
          ? 'Saved Google place'
          : (memory.stopName ?? null),
        dayNumber: stop?.dayNumber ?? null,
        stopPosition: stop?.position ?? null,
        providerPlaceId: memory.stopProviderId ?? null,
        placeId: stopPlaceId,
      };
    });

    const days: SocialDay[] = [...tripDays]
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((day) => ({
        dayNumber: day.dayNumber,
        stops: [...day.places]
          .sort((a, b) => a.position - b.position)
          .map((stop) => ({
            name:
              stop.provider === PlaceProvider.Google
                ? 'Saved Google place'
                : (stop.name ?? 'Stop'),
            provider: stop.provider,
            providerPlaceId: stop.providerPlaceId ?? null,
            placeId: stop.placeId ?? null,
          })),
      }));

    const authorName = await this.displayName(userId);
    const created = await this.posts.create({
      id: input.id,
      order: new Types.ObjectId().toHexString(),
      authorId: userId,
      authorName,
      sourceTripId: trip.id,
      title: trip.name,
      caption,
      memberCount: trip.members.length + 1,
      published: true,
      version: 1,
      days,
      photoIds: selected.map((memory) => memory.photoId!),
      photoAuthorIds: selected.map((memory) => memory.authorId),
      photos,
      selectedMemoryIds: [...input.memoryIds],
      likedBy: [],
      savedBy: [],
      comments: [],
      deletedCommentIds: [],
    });

    if (!created) {
      return this.publish(userId, input);
    }

    return this.toResponse(created, userId, true);
  }

  async react(
    userId: string,
    id: string,
    kind: 'like' | 'save',
    active: boolean,
  ): Promise<PostResponseDto> {
    const { post, changed } = await this.mutateChanged(id, (draft) => {
      const list = kind === 'like' ? draft.likedBy : draft.savedBy;
      if (!active) {
        const next = list.filter((entry) => entry !== userId);
        if (next.length === list.length) {
          return false;
        }
        if (kind === 'like') {
          draft.likedBy = next;
        } else {
          draft.savedBy = next;
        }
        return true;
      }

      if (list.includes(userId)) {
        return false;
      }

      if (list.length >= MAX_REACTIONS) {
        throw new ApiError(
          400,
          'REACTION_LIMIT',
          'This post has reached its interaction limit.',
        );
      }

      list.push(userId);
      return true;
    });

    if (changed) {
      if (active) {
        await this.notifications.dispatch({
          recipientId: post.authorId,
          actorId: userId,
          kind:
            kind === 'like'
              ? NotificationKind.PostLike
              : NotificationKind.PostSave,
          postId: post.id,
          title: post.title,
          dedupeKey: `${kind}:${post.id}:${userId}`,
        });
      }
      const now = new Date().toISOString();
      await this.events.publishBestEffort({
        eventId: randomUUID(),
        type:
          kind === 'like'
            ? BEHAVIOR_EVENT_TYPES.Like
            : BEHAVIOR_EVENT_TYPES.Save,
        actorUserId: userId,
        occurredAt: now,
        receivedAt: now,
        postId: post.id,
        active,
        schemaVersion: 1,
      });
    }

    return this.toResponse(post, userId, true);
  }

  async comment(
    userId: string,
    id: string,
    input: CommentDto,
  ): Promise<PostResponseDto> {
    this.validateId(input.id);
    const text = input.text?.trim() ?? '';
    if (text.length === 0 || text.length > 1000) {
      throw new ApiError(
        400,
        'INVALID_COMMENT',
        'Write a comment of 1–1,000 characters.',
      );
    }

    const authorName = await this.displayName(userId);
    const { post, changed } = await this.mutateChanged(id, (draft) => {
      if (draft.deletedCommentIds.includes(input.id)) {
        throw new ApiError(
          409,
          'COMMENT_REMOVED',
          'This comment was removed. Start a new comment if needed.',
        );
      }
      const existing = draft.comments.find((entry) => entry.id === input.id);
      if (existing) {
        if (existing.authorId !== userId || existing.text !== text) {
          throw new ApiError(
            409,
            'COMMENT_CONFLICT',
            'This comment ID is already used.',
          );
        }
        return false;
      }
      if (
        draft.comments.length + draft.deletedCommentIds.length >=
        MAX_COMMENTS
      ) {
        throw new ApiError(
          400,
          'COMMENT_LIMIT',
          'This conversation has reached its comment limit.',
        );
      }
      draft.comments.push({
        id: input.id,
        authorId: userId,
        authorName,
        text,
        createdAt: new Date(),
      });
      return true;
    });

    if (changed) {
      await this.notifications.dispatch({
        recipientId: post.authorId,
        actorId: userId,
        kind: NotificationKind.PostComment,
        postId: post.id,
        title: post.title,
        dedupeKey: `comment:${input.id}`,
      });
      const now = new Date().toISOString();
      await this.events.publishBestEffort({
        eventId: randomUUID(),
        type: BEHAVIOR_EVENT_TYPES.Comment,
        actorUserId: userId,
        occurredAt: now,
        receivedAt: now,
        postId: post.id,
        operation: 'create',
        schemaVersion: 1,
      });
    }

    return this.toResponse(post, userId, true);
  }

  async deleteComment(
    userId: string,
    id: string,
    commentId: string,
  ): Promise<PostResponseDto> {
    const { post, changed } = await this.mutateChanged(id, (draft, current) => {
      const index = draft.comments.findIndex((entry) => entry.id === commentId);
      if (index < 0) {
        return false;
      }
      const comment = draft.comments[index];
      if (comment.authorId !== userId && current.authorId !== userId) {
        throw new ApiError(
          403,
          'COMMENT_FORBIDDEN',
          'You can only remove your own comments.',
        );
      }
      draft.comments.splice(index, 1);
      draft.deletedCommentIds.push(comment.id);
      return true;
    });

    if (changed) {
      const now = new Date().toISOString();
      await this.events.publishBestEffort({
        eventId: randomUUID(),
        type: BEHAVIOR_EVENT_TYPES.Comment,
        actorUserId: userId,
        occurredAt: now,
        receivedAt: now,
        postId: post.id,
        operation: 'delete',
        schemaVersion: 1,
      });
    }

    return this.toResponse(post, userId, true);
  }

  async edit(
    userId: string,
    id: string,
    input: EditCaptionDto,
  ): Promise<PostResponseDto> {
    const caption = this.validateCaption(input.caption);
    const { post } = await this.mutateChanged(id, (draft, current) => {
      if (current.authorId !== userId) {
        throw new ApiError(
          403,
          'POST_FORBIDDEN',
          'Only the author can edit this post.',
        );
      }
      if (
        current.version !== input.expectedVersion &&
        current.caption !== caption
      ) {
        throw new ApiError(
          409,
          'POST_CONFLICT',
          'Refresh this post before applying your edit.',
          undefined,
          current.version,
        );
      }
      if (current.caption === caption) {
        return false;
      }
      draft.caption = caption;
      return true;
    });

    return this.toResponse(post, userId, true);
  }

  async unpublish(userId: string, id: string): Promise<void> {
    const existing = await this.posts.findById(id);
    if (existing?.authorId === userId && !existing.published) {
      return;
    }

    await this.mutateChanged(id, (draft, current) => {
      if (current.authorId !== userId) {
        throw new ApiError(
          403,
          'POST_FORBIDDEN',
          'Only the author can unpublish this post.',
        );
      }
      draft.published = false;
      return true;
    });
  }

  async photo(id: string, index: number): Promise<PhotoResponse> {
    const post = await this.required(id);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= post.photoIds.length
    ) {
      throw new ApiError(404, 'PHOTO_NOT_FOUND', 'Photo not found.');
    }
    const ownerId =
      index < post.photoAuthorIds.length
        ? post.photoAuthorIds[index]
        : post.authorId;
    return this.media.read(ownerId, post.photoIds[index]);
  }

  private async hydrateList(
    posts: SocialPost[],
    viewerId: string,
  ): Promise<PostResponseDto[]> {
    if (posts.length === 0) {
      return [];
    }

    const placeIds = [
      ...new Set(posts.flatMap((post) => this.placeIdsOf(post))),
    ];
    const [cachedPlaces, authors] = await Promise.all([
      placeIds.length > 0
        ? this.places.findValidPlaces(placeIds)
        : Promise.resolve([]),
      this.users.findManyByIds(posts.map((post) => post.authorId)),
    ]);

    const placeMap = new Map(
      cachedPlaces.map((entry) => [entry.providerPlaceId, entry]),
    );
    const userMap = new Map(authors.map((user) => [user._id.toString(), user]));
    const authorViews = new Map<string, PostAuthorResponseDto>();

    const items: PostResponseDto[] = [];
    for (const post of posts) {
      let author = authorViews.get(post.authorId);
      if (!author) {
        author = await this.resolveAuthor(
          userMap.get(post.authorId) ?? null,
          post.authorName,
        );
        authorViews.set(post.authorId, author);
      }
      items.push(
        await this.toResponse(post, viewerId, false, placeMap, author),
      );
    }

    return items;
  }

  private async toResponse(
    post: SocialPost,
    viewerId: string,
    detail: boolean,
    resolvedPlaces?: Map<string, GooglePlaceCacheDocument>,
    resolvedAuthor?: PostAuthorResponseDto,
  ): Promise<PostResponseDto> {
    const author =
      resolvedAuthor ??
      (await this.resolveAuthor(
        isValidObjectId(post.authorId)
          ? await this.users.findById(post.authorId)
          : null,
        post.authorName,
      ));

    let placeMap = resolvedPlaces;
    if (!placeMap) {
      const placeIds = [...new Set(this.placeIdsOf(post))];
      const cached =
        placeIds.length > 0 ? await this.places.findValidPlaces(placeIds) : [];
      placeMap = new Map(cached.map((entry) => [entry.providerPlaceId, entry]));
    }

    const days = post.days.map((day) => ({
      dayNumber: day.dayNumber,
      stops: day.stops.map((stop) => {
        const cached =
          stop.provider === PlaceProvider.Google && stop.providerPlaceId
            ? placeMap.get(stop.providerPlaceId)
            : undefined;
        return {
          name: cached ? cached.name : stop.name,
          provider: stop.provider,
          providerPlaceId: stop.providerPlaceId ?? null,
          placeId: stop.placeId ?? null,
        };
      }),
    }));

    const photoCount = post.photoIds.length;
    const metadataLimit = detail ? photoCount : Math.min(1, photoCount);
    const photos = Array.from({ length: metadataLimit }, (_, index) => {
      const found = post.photos.find((item) => item.index === index);
      const base: SocialPhotoMetadata = found ?? {
        index,
        authorName: post.authorName,
        caption: null,
        sharedAt: post.createdAt ?? new Date(),
        stopId: null,
        stopName: null,
        dayNumber: null,
        stopPosition: null,
        providerPlaceId: null,
        placeId: null,
      };
      const cached = base.providerPlaceId
        ? placeMap.get(base.providerPlaceId)
        : undefined;
      return {
        index: base.index,
        authorName: base.authorName,
        caption: base.caption ?? null,
        sharedAt: base.sharedAt,
        stopId: base.stopId ?? null,
        stopName: cached ? cached.name : (base.stopName ?? null),
        dayNumber: base.dayNumber ?? null,
        stopPosition: base.stopPosition ?? null,
        providerPlaceId: base.providerPlaceId ?? null,
        placeId: base.placeId ?? null,
      };
    });

    const comments = detail
      ? post.comments.map((comment) => ({
          id: comment.id,
          authorName: comment.authorName,
          text: comment.text,
          createdAt: comment.createdAt,
          canDelete:
            comment.authorId === viewerId || post.authorId === viewerId,
        }))
      : [];

    return {
      id: post.id,
      authorName: author.authorName,
      isYou: post.authorId === viewerId,
      title: post.title,
      caption: post.caption,
      createdAt: post.createdAt ?? new Date(),
      version: post.version,
      days,
      photoCount,
      likeCount: post.likedBy.length,
      liked: post.likedBy.includes(viewerId),
      saved: post.savedBy.includes(viewerId),
      commentCount: post.comments.length,
      comments,
      photos,
      authorAvatarUrl: author.avatarUrl,
      authorAvatarExpiresAt: author.expiresAt,
      authorId: post.authorId,
      memberCount: post.memberCount ?? null,
    };
  }

  private async mutateChanged(
    id: string,
    mutate: (draft: SocialPostMutation, current: SocialPost) => boolean,
  ): Promise<{ post: SocialPost; changed: boolean }> {
    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const current = await this.required(id);
      const draft: SocialPostMutation = {
        caption: current.caption,
        published: current.published,
        likedBy: [...current.likedBy],
        savedBy: [...current.savedBy],
        comments: current.comments.map((comment) => ({
          id: comment.id,
          authorId: comment.authorId,
          authorName: comment.authorName,
          text: comment.text,
          createdAt: comment.createdAt,
        })),
        deletedCommentIds: [...current.deletedCommentIds],
      };

      if (!mutate(draft, current)) {
        return { post: current, changed: false };
      }

      const updated = await this.posts.replaceWithVersion(
        current.id,
        current.version,
        draft,
      );
      if (updated) {
        return { post: updated, changed: true };
      }
    }

    throw new ApiError(
      409,
      'POST_CONFLICT',
      'This post changed. Please retry.',
    );
  }

  private async required(id: string): Promise<SocialPost> {
    const post = await this.posts.findById(id);
    if (!post || !post.published) {
      throw new ApiError(
        404,
        'POST_UNAVAILABLE',
        'This post is no longer available.',
      );
    }
    return post;
  }

  private async displayName(userId: string): Promise<string> {
    const user = isValidObjectId(userId)
      ? await this.users.findById(userId)
      : null;
    return displayNameOf(user);
  }

  private async resolveAuthor(
    user: UserDocument | null,
    fallbackName: string,
  ): Promise<PostAuthorResponseDto> {
    const authorName = user ? displayNameOf(user) : fallbackName;
    if (user?.avatarPhotoId) {
      const photo = await this.media.optional(
        user._id.toString(),
        user.avatarPhotoId,
      );
      if (photo) {
        return {
          authorName,
          avatarUrl: photo.thumbnailUrl ?? photo.url,
          expiresAt: photo.expiresAt,
        };
      }
    }
    return { authorName, avatarUrl: null, expiresAt: null };
  }

  private placeIdsOf(post: SocialPost): string[] {
    const ids: string[] = [];
    for (const day of post.days) {
      for (const stop of day.stops) {
        if (stop.provider === PlaceProvider.Google && stop.providerPlaceId) {
          ids.push(stop.providerPlaceId);
        }
      }
    }
    for (const photo of post.photos) {
      if (photo.providerPlaceId) {
        ids.push(photo.providerPlaceId);
      }
    }
    return ids;
  }

  private validateId(id: string | undefined): void {
    if (!id || !ID_PATTERN.test(id)) {
      throw new ApiError(400, 'INVALID_ID', 'Use a valid request ID.');
    }
  }

  private validateCaption(text: string | undefined): string {
    const trimmed = text?.trim() ?? '';
    if (trimmed.length === 0 || trimmed.length > 2000) {
      throw new ApiError(
        400,
        'INVALID_CAPTION',
        'Write a recap of 1–2,000 characters.',
      );
    }
    return trimmed;
  }
}
