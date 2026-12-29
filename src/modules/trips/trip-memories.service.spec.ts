import { ApiError } from '../../common/errors/api-error';
import { MediaService } from '../media/media.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PlacesService } from '../places/places.service';
import { MemoryKind } from '../../shared/enums/memory-kind.enum';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { UserDocument } from '../users/user.schema';
import { UsersRepository } from '../users/users.repository';
import { ItineraryDayDocument } from './itinerary-day.schema';
import { ItineraryRepository } from './itinerary.repository';
import { MemoryRequestDto } from './dto/memory.dto';
import { Trip, TripDocument } from './trip.schema';
import { TripMemoryDocument } from './trip-memory.schema';
import { TripMemoriesRepository } from './trip-memories.repository';
import { TripMemoriesService } from './trip-memories.service';

const OWNER = '665f1c2b9a1e4b0000000001';
const MEMBER = '665f1c2b9a1e4b0000000002';
const OUTSIDER = '665f1c2b9a1e4b0000000003';

const trip = (overrides: Partial<Trip> = {}): TripDocument =>
  ({
    id: 'trip-1',
    ownerId: OWNER,
    members: [{ userId: MEMBER, role: TripRole.Member, joinedAt: new Date() }],
    invitation: null,
    name: 'Đà Lạt 3 ngày',
    startDate: '2026-12-14',
    numberOfDays: 3,
    destinations: [],
    note: null,
    status: TripStatus.Draft,
    startedAt: null,
    completedAt: null,
    version: 1,
    ...overrides,
  }) as unknown as TripDocument;

const day = (): ItineraryDayDocument =>
  ({
    tripId: 'trip-1',
    dayId: 'day-1',
    dayNumber: 1,
    date: '2026-12-14',
    version: 1,
    places: [
      {
        id: 'stop-1',
        dayId: 'day-1',
        position: 0,
        name: 'Hồ Xuân Hương',
        note: null,
        provider: PlaceProvider.Google,
        providerPlaceId: 'ChIJ-stop',
        placeId: 'place-1',
        address: null,
        latitude: 11.9404,
        longitude: 108.4583,
        photo: null,
        startTime: null,
        endTime: null,
        activity: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  }) as unknown as ItineraryDayDocument;

const memory = (
  overrides: Partial<TripMemoryDocument> = {},
): TripMemoryDocument =>
  ({
    id: 'memory_aaaaaaaa',
    tripId: 'trip-1',
    authorId: MEMBER,
    authorName: 'Editor',
    kind: MemoryKind.Note,
    stopId: null,
    stopName: null,
    stopProviderId: null,
    stopPlaceId: null,
    dayDate: null,
    text: 'Cà phê sáng',
    photoId: null,
    captureLatitude: null,
    captureLongitude: null,
    captureAccuracy: null,
    onSite: null,
    reactions: [],
    createdAt: new Date('2026-12-14T02:00:00.000Z'),
    ...overrides,
  }) as unknown as TripMemoryDocument;

const user = (id: string, displayName: string | null): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id}@travelbag.app`,
    displayName,
  }) as unknown as UserDocument;

const input = (
  overrides: Partial<MemoryRequestDto> = {},
): MemoryRequestDto => ({
  id: 'memory_bbbbbbbb',
  kind: MemoryKind.Note,
  stopId: null,
  text: 'Cà phê sáng',
  photoId: null,
  ...overrides,
});

const build = () => {
  const memories = {
    listByTrip: jest.fn(),
    findOne: jest.fn(),
    countByTrip: jest.fn(),
    findQuickCheckin: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
    setReaction: jest.fn(),
  } as unknown as TripMemoriesRepository;
  const itinerary = { findByTrip: jest.fn() } as unknown as ItineraryRepository;
  const users = { findById: jest.fn() } as unknown as UsersRepository;
  const media = {
    read: jest.fn(),
    optional: jest.fn(),
  } as unknown as MediaService;
  const places = {
    findCached: jest.fn(),
  } as unknown as PlacesService;
  const notifications = {
    dispatch: jest.fn().mockResolvedValue(true),
  } as unknown as NotificationsService;

  return {
    service: new TripMemoriesService(
      memories,
      itinerary,
      users,
      media,
      places,
      notifications,
    ),
    memories: memories as unknown as {
      listByTrip: jest.Mock;
      findOne: jest.Mock;
      countByTrip: jest.Mock;
      findQuickCheckin: jest.Mock;
      create: jest.Mock;
      updateOne: jest.Mock;
      deleteOne: jest.Mock;
      setReaction: jest.Mock;
    },
    itinerary: itinerary as unknown as { findByTrip: jest.Mock },
    users: users as unknown as { findById: jest.Mock },
    media: media as unknown as { read: jest.Mock; optional: jest.Mock },
    places: places as unknown as { findCached: jest.Mock },
    notifications: notifications as unknown as { dispatch: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('TripMemoriesService', () => {
  describe('add', () => {
    it('rejects an unusable id', async () => {
      const { service } = build();

      await expectApiError(
        service.add(trip(), MEMBER, input({ id: 'bad id' })),
        400,
        'INVALID_MEMORY',
      );
    });

    it('rejects an unknown kind', async () => {
      const { service } = build();

      await expectApiError(
        service.add(trip(), MEMBER, input({ kind: 'video' })),
        400,
        'INVALID_MEMORY',
      );
    });

    it('requires text for a note', async () => {
      const { service } = build();

      await expectApiError(
        service.add(trip(), MEMBER, input({ text: '   ' })),
        400,
        'INVALID_MEMORY',
      );
    });

    it('requires a place for a check-in', async () => {
      const { service } = build();

      await expectApiError(
        service.add(trip(), MEMBER, input({ kind: MemoryKind.Checkin })),
        400,
        'INVALID_MEMORY',
      );
    });

    it('rejects text over 2,000 characters', async () => {
      const { service } = build();

      await expectApiError(
        service.add(trip(), MEMBER, input({ text: 'a'.repeat(2001) })),
        400,
        'INVALID_MEMORY',
      );
    });

    it('rejects an out-of-range location', async () => {
      const { service } = build();

      await expectApiError(
        service.add(
          trip(),
          MEMBER,
          input({
            kind: MemoryKind.Checkin,
            text: null,
            location: { latitude: 120, longitude: 108 },
          }),
        ),
        400,
        'INVALID_LOCATION',
      );
    });

    it('rejects a nearby place that is not present in valid cache', async () => {
      const { service, places } = build();
      places.findCached.mockResolvedValue(null);

      await expectApiError(
        service.add(
          trip(),
          MEMBER,
          input({
            kind: MemoryKind.Checkin,
            text: null,
            place: { providerPlaceId: 'ChIJ-nearby' },
          }),
        ),
        400,
        'PLACE_UNAVAILABLE',
      );
    });

    it('stores a check-in against a cached nearby place and computes onSite', async () => {
      const { service, memories, users, places } = build();
      memories.findOne.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(0);
      users.findById.mockResolvedValue(user(MEMBER, 'Editor'));
      places.findCached.mockResolvedValue({
        providerPlaceId: 'ChIJ-nearby',
        name: 'Cộng Cà Phê',
        latitude: 11.9404,
        longitude: 108.4583,
      });
      memories.create.mockImplementation((value: Partial<TripMemoryDocument>) =>
        Promise.resolve(memory(value)),
      );

      const result = await service.add(
        trip(),
        MEMBER,
        input({
          kind: MemoryKind.Checkin,
          text: null,
          place: { providerPlaceId: 'ChIJ-nearby' },
          location: {
            latitude: 11.9405,
            longitude: 108.4583,
            accuracyMeters: 15,
          },
        }),
      );

      expect(memories.create).toHaveBeenCalledWith(
        expect.objectContaining({
          stopId: null,
          stopName: 'Cộng Cà Phê',
          stopProviderId: 'ChIJ-nearby',
          onSite: true,
        }),
      );
      expect(result.stopName).toBe('Cộng Cà Phê');
    });

    it('stores a photo once media is ready', async () => {
      const { service, memories, media, users } = build();
      memories.findOne.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(0);
      media.read.mockResolvedValue({ id: 'photo-1' });
      users.findById.mockResolvedValue(user(MEMBER, 'Editor'));
      memories.create.mockImplementation((value: Partial<TripMemoryDocument>) =>
        Promise.resolve(memory(value)),
      );

      const result = await service.add(
        trip(),
        MEMBER,
        input({ kind: MemoryKind.Photo, text: null, photoId: 'photo-1' }),
      );

      expect(media.read).toHaveBeenCalledWith(MEMBER, 'photo-1');
      expect(memories.create).toHaveBeenCalledWith(
        expect.objectContaining({ photoId: 'photo-1' }),
      );
      expect(result.hasPhoto).toBe(true);
    });

    it('refuses a photo the member does not own', async () => {
      const { service, memories, media } = build();
      memories.findOne.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(0);
      media.read.mockRejectedValue(
        new ApiError(404, 'PHOTO_NOT_FOUND', 'Photo not found.'),
      );

      await expectApiError(
        service.add(
          trip(),
          MEMBER,
          input({ kind: MemoryKind.Photo, text: null, photoId: 'photo-1' }),
        ),
        404,
        'PHOTO_NOT_FOUND',
      );
    });

    it('returns the existing memory when the same id is retried', async () => {
      const { service, memories } = build();
      const existing = memory();
      memories.findOne.mockResolvedValue(existing);
      memories.create.mockResolvedValue(existing);

      const result = await service.add(trip(), MEMBER, input());

      expect(result.id).toBe('memory_aaaaaaaa');
      expect(memories.create).not.toHaveBeenCalled();
    });

    it('refuses an id reused with different content', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(memory());

      await expectApiError(
        service.add(trip(), MEMBER, input({ text: 'Nội dung khác' })),
        409,
        'MEMORY_ID_CONFLICT',
      );
    });

    it('reuses the quick check-in already recorded at a stop', async () => {
      const { service, memories, itinerary } = build();
      const visit = memory({
        id: 'memory_cccccccc',
        kind: MemoryKind.Checkin,
        stopId: 'stop-1',
      });
      memories.findOne.mockResolvedValue(null);
      memories.findQuickCheckin.mockResolvedValue(visit);
      itinerary.findByTrip.mockResolvedValue([day()]);

      const result = await service.add(
        trip(),
        MEMBER,
        input({ kind: MemoryKind.Checkin, text: null, stopId: 'stop-1' }),
      );

      expect(result.id).toBe('memory_cccccccc');
      expect(memories.create).not.toHaveBeenCalled();
    });

    it('rejects a stop that no longer exists', async () => {
      const { service, memories, itinerary } = build();
      memories.findOne.mockResolvedValue(null);
      memories.findQuickCheckin.mockResolvedValue(null);
      itinerary.findByTrip.mockResolvedValue([day()]);

      await expectApiError(
        service.add(
          trip(),
          MEMBER,
          input({ kind: MemoryKind.Checkin, text: null, stopId: 'stop-gone' }),
        ),
        409,
        'STOP_UNAVAILABLE',
      );
    });

    it('stores a note with the author name', async () => {
      const { service, memories, users } = build();
      memories.findOne.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(0);
      users.findById.mockResolvedValue(user(MEMBER, 'Editor'));
      memories.create.mockImplementation((value: Partial<TripMemoryDocument>) =>
        Promise.resolve(memory(value)),
      );

      const result = await service.add(trip(), MEMBER, input());

      expect(memories.create).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: 'trip-1',
          authorId: MEMBER,
          authorName: 'Editor',
          kind: MemoryKind.Note,
          text: 'Cà phê sáng',
          photoId: null,
        }),
      );
      expect(result.isYou).toBe(true);
      expect(result.canDelete).toBe(true);
      expect(result.hasPhoto).toBe(false);
    });

    it('copies the stop context into a check-in', async () => {
      const { service, memories, itinerary, users } = build();
      memories.findOne.mockResolvedValue(null);
      memories.findQuickCheckin.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(0);
      itinerary.findByTrip.mockResolvedValue([day()]);
      users.findById.mockResolvedValue(user(MEMBER, 'Editor'));
      memories.create.mockImplementation((value: Partial<TripMemoryDocument>) =>
        Promise.resolve(memory(value)),
      );

      const result = await service.add(
        trip(),
        MEMBER,
        input({
          kind: MemoryKind.Checkin,
          text: null,
          stopId: 'stop-1',
          location: {
            latitude: 11.9405,
            longitude: 108.4584,
            accuracyMeters: 20,
          },
        }),
      );

      expect(memories.create).toHaveBeenCalledWith(
        expect.objectContaining({
          stopId: 'stop-1',
          stopName: 'Hồ Xuân Hương',
          stopProviderId: 'ChIJ-stop',
          stopPlaceId: 'place-1',
          dayDate: '2026-12-14',
          onSite: true,
        }),
      );
      expect(result.googlePlace).toBe(true);
      expect(result.onSite).toBe(true);
      expect(result.dayDate).toBe('2026-12-14');
    });

    it('marks a check-in far from the stop as not on site', async () => {
      const { service, memories, itinerary, users } = build();
      memories.findOne.mockResolvedValue(null);
      memories.findQuickCheckin.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(0);
      itinerary.findByTrip.mockResolvedValue([day()]);
      users.findById.mockResolvedValue(user(MEMBER, 'Editor'));
      memories.create.mockImplementation((value: Partial<TripMemoryDocument>) =>
        Promise.resolve(memory(value)),
      );

      const result = await service.add(
        trip(),
        MEMBER,
        input({
          kind: MemoryKind.Checkin,
          text: null,
          stopId: 'stop-1',
          location: {
            latitude: 10.7626,
            longitude: 106.6602,
            accuracyMeters: 15,
          },
        }),
      );

      expect(result.onSite).toBe(false);
    });

    it('stops at the 1,000-memory album limit', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(null);
      memories.countByTrip.mockResolvedValue(1000);

      await expectApiError(
        service.add(trip(), MEMBER, input()),
        400,
        'ALBUM_FULL',
      );
    });
  });

  describe('list', () => {
    it('resolves authors and owner delete rights', async () => {
      const { service, memories, users } = build();
      memories.listByTrip.mockResolvedValue([memory()]);
      users.findById.mockResolvedValue(user(MEMBER, 'Minh'));

      const result = await service.list(trip(), OWNER);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        authorName: 'Minh',
        isYou: false,
        canDelete: true,
        kind: MemoryKind.Note,
      });
    });
  });

  describe('react', () => {
    it('rejects an unsupported emoji', async () => {
      const { service } = build();

      await expectApiError(
        service.react(trip(), MEMBER, 'memory_aaaaaaaa', '🍕'),
        400,
        'INVALID_REACTION',
      );
    });

    it('returns grouped reactions after setting one', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValueOnce(memory()).mockResolvedValueOnce(
        memory({
          reactions: [
            { userId: MEMBER, emoji: '❤️' },
            { userId: OWNER, emoji: '❤️' },
            { userId: OWNER, emoji: '😂' },
          ],
        }),
      );

      const result = await service.react(
        trip(),
        MEMBER,
        'memory_aaaaaaaa',
        '❤️',
      );

      expect(memories.setReaction).toHaveBeenCalledWith(
        'trip-1',
        'memory_aaaaaaaa',
        MEMBER,
        '❤️',
      );
      expect(result).toEqual([
        { emoji: '❤️', count: 2, isYou: true },
        { emoji: '😂', count: 1, isYou: false },
      ]);
    });

    it('404s a memory that is gone', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(null);

      await expectApiError(
        service.react(trip(), MEMBER, 'memory_gone', '❤️'),
        404,
        'MEMORY_NOT_FOUND',
      );
    });
  });

  describe('reactors', () => {
    it('pages reactors after the cursor and flags membership', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(
        memory({
          reactions: [
            { userId: OWNER, emoji: '❤️' },
            { userId: MEMBER, emoji: '❤️' },
            { userId: OUTSIDER, emoji: '❤️' },
          ],
        }),
      );

      const result = await service.reactors(
        trip(),
        MEMBER,
        'memory_aaaaaaaa',
        '❤️',
        MEMBER,
      );

      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toMatchObject({
        userId: OUTSIDER,
        isYou: false,
        isMember: false,
      });
      expect(result.nextCursor).toBeNull();
    });

    it('rejects an unsupported filter', async () => {
      const { service } = build();

      await expectApiError(
        service.reactors(trip(), MEMBER, 'memory_aaaaaaaa', '🍕', undefined),
        400,
        'INVALID_REACTION_FILTER',
      );
    });
  });

  describe('remove', () => {
    it('stays silent when the memory is already gone', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(null);

      await expect(
        service.remove(trip(), MEMBER, 'memory_gone'),
      ).resolves.toBeUndefined();
      expect(memories.deleteOne).not.toHaveBeenCalled();
    });

    it('blocks a member deleting someone else memory', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(memory({ authorId: OWNER }));

      await expectApiError(
        service.remove(trip(), MEMBER, 'memory_aaaaaaaa'),
        403,
        'MEMORY_DELETE_FORBIDDEN',
      );
    });

    it('lets the owner delete any memory', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(memory());

      await service.remove(trip(), OWNER, 'memory_aaaaaaaa');

      expect(memories.deleteOne).toHaveBeenCalledWith(
        'trip-1',
        'memory_aaaaaaaa',
      );
    });
  });

  describe('photo', () => {
    it('404s a memory without a photo', async () => {
      const { service, memories } = build();
      memories.findOne.mockResolvedValue(memory());

      await expectApiError(
        service.photo(trip(), 'memory_aaaaaaaa'),
        404,
        'MEMORY_NOT_FOUND',
      );
    });

    it('returns the signed photo asset for a member', async () => {
      const { service, memories, media } = build();
      memories.findOne.mockResolvedValue(memory({ photoId: 'photo-1' }));
      const asset = {
        id: 'photo-1',
        url: 'https://cdn.example/full.jpg',
        thumbnailUrl: 'https://cdn.example/thumb.jpg',
        feedUrl: 'https://cdn.example/feed.jpg',
        expiresAt: new Date(),
        processingStatus: 'ready',
      };
      media.read.mockResolvedValue(asset);

      await expect(
        service.photo(trip(), 'memory_aaaaaaaa'),
      ).resolves.toMatchObject({ id: 'photo-1' });
      expect(media.read).toHaveBeenCalledWith(MEMBER, 'photo-1');
    });
  });

  describe('author', () => {
    it('returns the current display name', async () => {
      const { service, memories, users } = build();
      memories.findOne.mockResolvedValue(memory());
      users.findById.mockResolvedValue(user(MEMBER, 'Minh'));

      await expect(service.author(trip(), 'memory_aaaaaaaa')).resolves.toEqual({
        authorName: 'Minh',
        avatarUrl: null,
        expiresAt: null,
      });
    });

    it('falls back to the stored name for a removed account', async () => {
      const { service, memories, users } = build();
      memories.findOne.mockResolvedValue(memory());
      users.findById.mockResolvedValue(null);

      const result = await service.author(trip(), 'memory_aaaaaaaa');

      expect(result.authorName).toBe('Editor');
    });
  });

  describe('collections, update description, and sorting', () => {
    it('sorts memories by oldest, author_asc, and filters by collectionId', async () => {
      const { service, memories, users } = build();
      users.findById.mockImplementation((id: string) =>
        Promise.resolve(id === OWNER ? user(OWNER, 'Bảo') : user(MEMBER, 'An')),
      );

      memories.listByTrip.mockResolvedValue([
        memory({
          id: 'mem_new',
          authorId: OWNER,
          authorName: 'Bảo',
          collectionId: 'col_1',
          collectionTitle: 'Chiều Đà Lạt',
          createdAt: new Date('2026-12-18T10:00:00.000Z'),
        }),
        memory({
          id: 'mem_old',
          authorId: MEMBER,
          authorName: 'An',
          collectionId: 'col_1',
          collectionTitle: 'Chiều Đà Lạt',
          createdAt: new Date('2026-12-18T08:00:00.000Z'),
        }),
        memory({
          id: 'mem_other',
          authorId: OWNER,
          authorName: 'Bảo',
          collectionId: 'col_2',
          createdAt: new Date('2026-12-18T09:00:00.000Z'),
        }),
      ]);

      const oldest = await service.list(trip(), OWNER, { sort: 'oldest' });
      expect(oldest.map((item) => item.id)).toEqual([
        'mem_old',
        'mem_other',
        'mem_new',
      ]);

      const byAuthor = await service.list(trip(), OWNER, {
        sort: 'author_asc',
      });
      expect(byAuthor.map((item) => item.authorName)).toEqual([
        'An',
        'Bảo',
        'Bảo',
      ]);

      const byCollection = await service.list(trip(), OWNER, {
        collectionId: 'col_1',
      });
      expect(byCollection.map((item) => item.id)).toEqual([
        'mem_new',
        'mem_old',
      ]);
    });

    it('lets the author or owner update memory description and rejects other members', async () => {
      const { service, memories, users } = build();
      const target = memory({
        id: 'mem_photo_1',
        kind: MemoryKind.Photo,
        photoId: 'p1',
        authorId: MEMBER,
        text: 'Mô tả cũ',
      });
      memories.findOne.mockResolvedValue(target);
      memories.updateOne.mockResolvedValue({
        ...target,
        text: 'Mô tả mới đã sửa',
      });
      users.findById.mockResolvedValue(user(MEMBER, 'Minh'));

      const updated = await service.update(trip(), MEMBER, 'mem_photo_1', {
        text: 'Mô tả mới đã sửa',
      });

      expect(memories.updateOne).toHaveBeenCalledWith('trip-1', 'mem_photo_1', {
        text: 'Mô tả mới đã sửa',
      });
      expect(updated.text).toBe('Mô tả mới đã sửa');
      expect(updated.canEdit).toBe(true);

      await expectApiError(
        service.update(trip(), OUTSIDER, 'mem_photo_1', { text: 'Hack' }),
        403,
        'MEMORY_EDIT_FORBIDDEN',
      );
    });
  });
});
