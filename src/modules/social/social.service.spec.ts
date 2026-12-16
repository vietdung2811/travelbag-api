import { Types } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { MemoryKind } from '../../shared/enums/memory-kind.enum';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { MediaService } from '../media/media.service';
import { MediaStatus } from '../media/media.schema';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { PlacesRepository } from '../places/places.repository';
import { ItineraryDayDocument } from '../trips/itinerary-day.schema';
import { ItineraryRepository } from '../trips/itinerary.repository';
import { TripMemoriesRepository } from '../trips/trip-memories.repository';
import { TripMemoryDocument } from '../trips/trip-memory.schema';
import { TripDocument } from '../trips/trip.schema';
import { TripsRepository } from '../trips/trips.repository';
import { UserDocument } from '../users/user.schema';
import { UsersRepository } from '../users/users.repository';
import {
  BEHAVIOR_EVENT_TYPES,
  BehaviorEventsPublisher,
} from './behavior-events.publisher';
import { SocialPost, SocialPostDocument } from './social-post.schema';
import { SocialSafetyRepository } from './social-safety.repository';
import { SocialRepository } from './social.repository';
import { SocialService } from './social.service';

const OWNER = '665f1c2b9a1e4b0000000001';
const MEMBER = '665f1c2b9a1e4b0000000002';
const OTHER = '665f1c2b9a1e4b0000000003';
const POST_ID = 'post_dalat_2026';

const makeUser = (
  id: string,
  displayName: string,
  avatarPhotoId: string | null = null,
): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id}@travelbag.app`,
    displayName,
    avatarPhotoId,
  }) as unknown as UserDocument;

const makePost = (overrides: Partial<SocialPost> = {}): SocialPostDocument =>
  ({
    id: POST_ID,
    order: new Types.ObjectId().toHexString(),
    authorId: OWNER,
    authorName: 'Owner',
    sourceTripId: 'trip-1',
    title: 'Đà Lạt 3 ngày',
    caption: 'Chuyến đi tuyệt vời',
    memberCount: 2,
    published: true,
    version: 1,
    days: [
      {
        dayNumber: 1,
        stops: [
          {
            name: 'Saved Google place',
            provider: PlaceProvider.Google,
            providerPlaceId: 'gp-1',
            placeId: 'p-1',
          },
        ],
      },
    ],
    photoIds: ['photo1.jpg'],
    photoAuthorIds: [OWNER],
    photos: [
      {
        index: 0,
        authorName: 'Owner',
        caption: 'Hồ Xuân Hương',
        sharedAt: new Date('2026-12-15T00:00:00.000Z'),
        stopId: 'stop-1',
        stopName: 'Saved Google place',
        dayNumber: 1,
        stopPosition: 0,
        providerPlaceId: 'gp-1',
        placeId: 'p-1',
      },
    ],
    selectedMemoryIds: ['mem-1'],
    likedBy: [],
    savedBy: [],
    comments: [],
    deletedCommentIds: [],
    createdAt: new Date('2026-12-15T00:00:00.000Z'),
    ...overrides,
  }) as unknown as SocialPostDocument;

const makeTrip = (overrides: Partial<TripDocument> = {}): TripDocument =>
  ({
    id: 'trip-1',
    ownerId: OWNER,
    members: [{ userId: MEMBER, role: TripRole.Member, joinedAt: new Date() }],
    name: 'Đà Lạt 3 ngày',
    status: TripStatus.Active,
    ...overrides,
  }) as unknown as TripDocument;

const makeMemory = (
  overrides: Partial<TripMemoryDocument> = {},
): TripMemoryDocument =>
  ({
    id: 'mem-1',
    tripId: 'trip-1',
    authorId: OWNER,
    authorName: 'Owner',
    kind: MemoryKind.Photo,
    stopId: 'stop-1',
    stopName: 'Hồ Xuân Hương',
    stopProviderId: 'gp-1',
    stopPlaceId: 'p-1',
    text: 'Sáng sớm',
    photoId: 'photo1.jpg',
    createdAt: new Date('2026-12-15T00:00:00.000Z'),
    ...overrides,
  }) as unknown as TripMemoryDocument;

const makeDay = (): ItineraryDayDocument =>
  ({
    tripId: 'trip-1',
    dayId: 'day-1',
    dayNumber: 1,
    date: '2026-12-15',
    version: 1,
    places: [
      {
        id: 'stop-1',
        position: 0,
        name: 'Hồ Xuân Hương',
        provider: PlaceProvider.Google,
        providerPlaceId: 'gp-1',
        placeId: 'p-1',
      },
    ],
  }) as unknown as ItineraryDayDocument;

const build = () => {
  const posts = {
    findById: jest.fn(),
    create: jest.fn(),
    list: jest.fn(),
    getFeedPosts: jest.fn(),
    replaceWithVersion: jest.fn(),
  } as unknown as SocialRepository;

  const safety = {
    blockedAuthorIds: jest.fn().mockResolvedValue([]),
  } as unknown as SocialSafetyRepository;

  const trips = {
    findVisible: jest.fn(),
  } as unknown as TripsRepository;

  const itinerary = {
    findByTrip: jest.fn().mockResolvedValue([makeDay()]),
  } as unknown as ItineraryRepository;

  const memories = {
    listByTrip: jest.fn(),
  } as unknown as TripMemoriesRepository;

  const users = {
    findById: jest.fn().mockResolvedValue(makeUser(OWNER, 'Owner')),
    findManyByIds: jest.fn().mockResolvedValue([makeUser(OWNER, 'Owner')]),
  } as unknown as UsersRepository;

  const media = {
    read: jest.fn().mockResolvedValue({
      id: 'photo1.jpg',
      url: 'https://r2/original',
      thumbnailUrl: 'https://r2/thumb',
      feedUrl: 'https://r2/feed',
      expiresAt: new Date('2026-12-15T01:00:00.000Z'),
      processingStatus: MediaStatus.Ready,
    }),
    optional: jest.fn().mockResolvedValue(null),
  } as unknown as MediaService;

  const places = {
    findValidPlaces: jest
      .fn()
      .mockResolvedValue([
        { providerPlaceId: 'gp-1', name: 'Hồ Xuân Hương (Google)' },
      ]),
  } as unknown as PlacesRepository;

  const notifications = {
    dispatch: jest.fn().mockResolvedValue(true),
  } as unknown as NotificationsService;

  const events = {
    publishBestEffort: jest.fn().mockResolvedValue(undefined),
  } as unknown as BehaviorEventsPublisher;

  const service = new SocialService(
    posts,
    safety,
    trips,
    itinerary,
    memories,
    users,
    media,
    places,
    notifications,
    events,
  );

  return {
    service,
    posts: posts as unknown as {
      findById: jest.Mock;
      create: jest.Mock;
      list: jest.Mock;
      getFeedPosts: jest.Mock;
      replaceWithVersion: jest.Mock;
    },
    safety: safety as unknown as { blockedAuthorIds: jest.Mock },
    trips: trips as unknown as { findVisible: jest.Mock },
    memories: memories as unknown as { listByTrip: jest.Mock },
    users: users as unknown as {
      findById: jest.Mock;
      findManyByIds: jest.Mock;
    },
    media: media as unknown as { read: jest.Mock; optional: jest.Mock },
    places: places as unknown as { findValidPlaces: jest.Mock },
    notifications: notifications as unknown as { dispatch: jest.Mock },
    events: events as unknown as { publishBestEffort: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('SocialService', () => {
  describe('publish', () => {
    it('publishes selected trip photos and resolves Google place names', async () => {
      const { service, posts, trips, memories } = build();
      posts.findById.mockResolvedValue(null);
      trips.findVisible.mockResolvedValue(makeTrip());
      memories.listByTrip.mockResolvedValue([makeMemory()]);
      posts.create.mockImplementation((input: SocialPost) =>
        Promise.resolve({ ...input, createdAt: new Date() }),
      );

      const response = await service.publish(OWNER, {
        id: POST_ID,
        tripId: 'trip-1',
        caption: '  Chuyến đi tuyệt vời  ',
        memoryIds: ['mem-1'],
      });

      expect(response.id).toBe(POST_ID);
      expect(response.caption).toBe('Chuyến đi tuyệt vời');
      expect(response.memberCount).toBe(2);
      expect(response.photoCount).toBe(1);
      expect(response.days[0].stops[0].name).toBe('Hồ Xuân Hương (Google)');
      expect(response.photos[0].stopName).toBe('Hồ Xuân Hương (Google)');
    });

    it('rejects invalid post id, caption, or empty/duplicate memoryIds', async () => {
      const { service } = build();

      await expectApiError(
        service.publish(OWNER, {
          id: 'bad',
          tripId: 'trip-1',
          caption: 'ok',
          memoryIds: ['mem-1'],
        }),
        400,
        'INVALID_ID',
      );
      await expectApiError(
        service.publish(OWNER, {
          id: POST_ID,
          tripId: 'trip-1',
          caption: '   ',
          memoryIds: ['mem-1'],
        }),
        400,
        'INVALID_CAPTION',
      );
      await expectApiError(
        service.publish(OWNER, {
          id: POST_ID,
          tripId: 'trip-1',
          caption: 'ok',
          memoryIds: ['mem-1', 'mem-1'],
        }),
        400,
        'INVALID_PHOTOS',
      );
    });

    it('treats an identical retry as idempotent and rejects conflicting reuse with 409', async () => {
      const { service, posts } = build();
      posts.findById.mockResolvedValue(makePost());

      const same = await service.publish(OWNER, {
        id: POST_ID,
        tripId: 'trip-1',
        caption: 'Chuyến đi tuyệt vời',
        memoryIds: ['mem-1'],
      });
      expect(same.id).toBe(POST_ID);

      await expectApiError(
        service.publish(OWNER, {
          id: POST_ID,
          tripId: 'trip-1',
          caption: 'Caption khác',
          memoryIds: ['mem-1'],
        }),
        409,
        'POST_ID_CONFLICT',
      );
    });

    it('prevents a member from publishing photos taken by another member', async () => {
      const { service, posts, trips, memories } = build();
      posts.findById.mockResolvedValue(null);
      trips.findVisible.mockResolvedValue(makeTrip());
      memories.listByTrip.mockResolvedValue([makeMemory({ authorId: OWNER })]);

      await expectApiError(
        service.publish(MEMBER, {
          id: POST_ID,
          tripId: 'trip-1',
          caption: 'Recap',
          memoryIds: ['mem-1'],
        }),
        403,
        'PUBLISH_OWN_PHOTOS_ONLY',
      );
    });

    it('rejects note-only memories and unready media', async () => {
      const { service, posts, trips, memories, media } = build();
      posts.findById.mockResolvedValue(null);
      trips.findVisible.mockResolvedValue(makeTrip());
      memories.listByTrip.mockResolvedValue([
        makeMemory({ kind: MemoryKind.Note, photoId: null }),
      ]);

      await expectApiError(
        service.publish(OWNER, {
          id: POST_ID,
          tripId: 'trip-1',
          caption: 'Recap',
          memoryIds: ['mem-1'],
        }),
        400,
        'PHOTO_NOT_IN_TRIP',
      );

      memories.listByTrip.mockResolvedValue([makeMemory()]);
      media.read.mockResolvedValueOnce({
        id: 'photo1.jpg',
        processingStatus: MediaStatus.Processing,
      });

      await expectApiError(
        service.publish(OWNER, {
          id: POST_ID,
          tripId: 'trip-1',
          caption: 'Recap',
          memoryIds: ['mem-1'],
        }),
        409,
        'MEDIA_NOT_READY',
      );
    });
  });

  describe('feed and batch', () => {
    it('paginates 12 posts, returns nextCursor, and omits comments in feed view', async () => {
      const { service, posts, safety } = build();
      safety.blockedAuthorIds.mockResolvedValue([OTHER]);
      const rows = Array.from({ length: 13 }, (_, index) =>
        makePost({
          id: `post_item_${index.toString().padStart(2, '0')}`,
          order: new Types.ObjectId().toHexString(),
          comments: [
            {
              id: 'comment_1',
              authorId: MEMBER,
              authorName: 'Member',
              text: 'Nice',
              createdAt: new Date(),
            },
          ],
        }),
      );
      posts.list.mockResolvedValue(rows);

      const page = await service.feed(OWNER, 'recent');

      expect(posts.list).toHaveBeenCalledWith(OWNER, 'recent', null, 13, [
        OTHER,
      ]);
      expect(page.items).toHaveLength(12);
      expect(page.nextCursor).toBe(rows[11].order);
      expect(page.items[0].comments).toEqual([]);
    });

    it('rejects invalid feed filter, invalid cursor, or unknown profile author', async () => {
      const { service, users } = build();

      await expectApiError(
        service.feed(OWNER, 'trending'),
        400,
        'INVALID_FEED',
      );
      await expectApiError(
        service.feed(OWNER, 'recent', 'bad-cursor'),
        400,
        'INVALID_FEED',
      );
      users.findById.mockResolvedValueOnce(null);
      await expectApiError(
        service.feed(OWNER, 'mine', undefined, OTHER),
        404,
        'USER_NOT_FOUND',
      );
    });

    it('hydrates batch posts in requested order and filters blocked authors', async () => {
      const { service, posts, safety } = build();
      safety.blockedAuthorIds.mockResolvedValue([OTHER]);
      posts.getFeedPosts.mockResolvedValue([
        makePost({ id: 'post_second_01' }),
        makePost({ id: 'post_first_001' }),
      ]);

      const items = await service.getFeedPosts(OWNER, [
        'post_first_001',
        'post_second_01',
      ]);

      expect(items.map((item) => item.id)).toEqual([
        'post_first_001',
        'post_second_01',
      ]);
      await expectApiError(
        service.getFeedPosts(OWNER, []),
        400,
        'INVALID_POST_IDS',
      );
    });
  });

  describe('reactions, comments, edit, unpublish, photo', () => {
    it('likes a post, fans out notification, and emits Kafka event', async () => {
      const { service, posts, notifications, events } = build();
      posts.findById.mockResolvedValue(makePost());
      posts.replaceWithVersion.mockResolvedValue(
        makePost({ likedBy: [MEMBER], version: 2 }),
      );

      const response = await service.react(MEMBER, POST_ID, 'like', true);

      expect(response.liked).toBe(true);
      expect(response.likeCount).toBe(1);
      expect(notifications.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: OWNER,
          actorId: MEMBER,
          kind: NotificationKind.PostLike,
          postId: POST_ID,
        }),
      );
      expect(events.publishBestEffort).toHaveBeenCalledWith(
        expect.objectContaining({
          type: BEHAVIOR_EVENT_TYPES.Like,
          postId: POST_ID,
          active: true,
        }),
      );
    });

    it('adds and removes comments with idempotency and ownership checks', async () => {
      const { service, posts, notifications, events } = build();
      posts.findById.mockResolvedValue(makePost());
      posts.replaceWithVersion.mockImplementation(
        (_id: string, version: number, mutation: Partial<SocialPost>) =>
          Promise.resolve(makePost({ ...mutation, version: version + 1 })),
      );

      const added = await service.comment(MEMBER, POST_ID, {
        id: 'comment_0001',
        text: 'Quá đẹp!',
      });
      expect(added.commentCount).toBe(1);
      expect(added.comments[0].canDelete).toBe(true);
      expect(notifications.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ kind: NotificationKind.PostComment }),
      );

      posts.findById.mockResolvedValue(
        makePost({
          comments: [
            {
              id: 'comment_0001',
              authorId: MEMBER,
              authorName: 'Member',
              text: 'Quá đẹp!',
              createdAt: new Date(),
            },
          ],
        }),
      );

      await expectApiError(
        service.deleteComment(OTHER, POST_ID, 'comment_0001'),
        403,
        'COMMENT_FORBIDDEN',
      );

      const removed = await service.deleteComment(
        OWNER,
        POST_ID,
        'comment_0001',
      );
      expect(removed.commentCount).toBe(0);
      expect(events.publishBestEffort).toHaveBeenCalledWith(
        expect.objectContaining({
          type: BEHAVIOR_EVENT_TYPES.Comment,
          operation: 'delete',
        }),
      );
    });

    it('rejects reusing a removed comment ID with 409 COMMENT_REMOVED', async () => {
      const { service, posts } = build();
      posts.findById.mockResolvedValue(
        makePost({ deletedCommentIds: ['comment_deleted_1'] }),
      );

      await expectApiError(
        service.comment(MEMBER, POST_ID, {
          id: 'comment_deleted_1',
          text: 'Retry',
        }),
        409,
        'COMMENT_REMOVED',
      );
    });

    it('enforces author check and optimistic version on edit and unpublish', async () => {
      const { service, posts } = build();
      posts.findById.mockResolvedValue(makePost({ version: 2 }));

      await expectApiError(
        service.edit(MEMBER, POST_ID, { caption: 'Hack', expectedVersion: 2 }),
        403,
        'POST_FORBIDDEN',
      );

      await expect(
        service.edit(OWNER, POST_ID, { caption: 'New', expectedVersion: 1 }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'POST_CONFLICT',
        currentVersion: 2,
      });

      posts.findById.mockResolvedValue(makePost({ published: false }));
      await expect(service.unpublish(OWNER, POST_ID)).resolves.toBeUndefined();
    });

    it('serves post photo by index and returns 404 when out of bounds', async () => {
      const { service, posts, media } = build();
      posts.findById.mockResolvedValue(
        makePost({ photoIds: ['p0.jpg'], photoAuthorIds: [MEMBER] }),
      );

      const photo = await service.photo(POST_ID, 0);
      expect(photo.url).toBe('https://r2/original');
      expect(media.read).toHaveBeenCalledWith(MEMBER, 'p0.jpg');

      await expectApiError(service.photo(POST_ID, 1), 404, 'PHOTO_NOT_FOUND');
    });
  });
});
