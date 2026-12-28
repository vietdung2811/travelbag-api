import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ApiError } from '../../common/errors/api-error';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { UpdateTripPlaceDto } from './dto/update-trip-place.dto';
import { ItineraryDayDocument, ItineraryPlace } from './itinerary-day.schema';
import { ItineraryRevisionAction } from './itinerary-day-revision.schema';
import { ItineraryRevisionsRepository } from './itinerary-revisions.repository';
import { ItineraryRepository } from './itinerary.repository';
import { ItineraryService } from './itinerary.service';
import { Trip } from './trip.schema';

const place = (id: string, position: number, name = id): ItineraryPlace => ({
  id,
  dayId: 'day-1',
  position,
  name,
  note: null,
  provider: PlaceProvider.Manual,
  providerPlaceId: null,
  placeId: null,
  address: null,
  latitude: null,
  longitude: null,
  photo: null,
  startTime: null,
  endTime: null,
  activity: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
});

const day = (
  places: ItineraryPlace[],
  overrides: Partial<ItineraryDayDocument> = {},
): ItineraryDayDocument => {
  const raw = {
    tripId: 'trip-1',
    dayId: 'day-1',
    dayNumber: 1,
    date: '2026-12-14',
    version: 1,
    places,
    ...overrides,
  };

  return {
    ...raw,
    toObject: () => raw,
  } as unknown as ItineraryDayDocument;
};

const trip = (overrides: Partial<Trip> = {}): Trip => ({
  id: 'trip-1',
  ownerId: 'owner',
  members: [],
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
});

const makeService = () => {
  const repository = {
    findDay: jest.fn(),
    findByTrip: jest.fn(),
    hasPlaceId: jest.fn().mockResolvedValue(false),
    replacePlaces: jest.fn(),
    setFinalized: jest.fn(),
    replaceDay: jest.fn(),
    deleteMissing: jest.fn(),
    updateDate: jest.fn(),
  } as unknown as ItineraryRepository;

  const revisions = {
    create: jest.fn().mockResolvedValue({}),
    findPage: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    findByVersion: jest.fn().mockResolvedValue(null),
    deleteByTrip: jest.fn().mockResolvedValue(undefined),
  } as unknown as ItineraryRevisionsRepository;

  return {
    service: new ItineraryService(repository, undefined, revisions),
    repository: repository as unknown as {
      findDay: jest.Mock;
      findByTrip: jest.Mock;
      hasPlaceId: jest.Mock;
      replacePlaces: jest.Mock;
      setFinalized: jest.Mock;
    },
    revisions: revisions as unknown as {
      create: jest.Mock;
      findPage: jest.Mock;
      findByVersion: jest.Mock;
      deleteByTrip: jest.Mock;
    },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

const expectVersionConflict = async (
  promise: Promise<unknown>,
  version: number,
) => {
  const error = await promise.then(
    () => null,
    (caught: ApiError) => caught,
  );

  expect(error).toMatchObject({
    status: 409,
    code: 'ITINERARY_VERSION_CONFLICT',
    currentVersion: version,
  });
};

describe('ItineraryService', () => {
  describe('addPlace', () => {
    it('appends the stop after the current last position', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([place('a', 0)]));
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 2 })),
      );

      const result = (await service.addPlace(trip(), 'day-1', {
        expectedVersion: 1,
        name: 'Hồ Xuân Hương',
      })) as { version: number; places: ItineraryPlace[] };

      expect(result.version).toBe(2);
      expect(result.places).toHaveLength(2);
      expect(result.places[1]).toMatchObject({
        position: 1,
        name: 'Hồ Xuân Hương',
        provider: PlaceProvider.Manual,
      });
      expect(repository.replacePlaces).toHaveBeenCalledWith(
        'trip-1',
        'day-1',
        1,
        expect.arrayContaining([
          expect.objectContaining({ id: 'a', position: 0 }),
        ]),
      );
    });

    it('inserts a timed stop in chronological order and renumbers positions', async () => {
      const { service, repository } = makeService();
      const morning = { ...place('a', 0, 'Sáng'), startTime: '08:00' };
      const afternoon = { ...place('b', 1, 'Chiều'), startTime: '14:00' };
      const flexible = place('c', 2, 'Tự do');

      repository.findDay.mockResolvedValue(day([morning, afternoon, flexible]));
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 2 })),
      );

      const result = (await service.addPlace(trip(), 'day-1', {
        expectedVersion: 1,
        id: 'midday',
        name: 'Trưa',
        startTime: '11:30',
        endTime: '13:00',
      })) as { places: ItineraryPlace[] };

      expect(result.places.map((entry) => [entry.id, entry.position])).toEqual([
        ['a', 0],
        ['midday', 1],
        ['b', 2],
        ['c', 3],
      ]);
    });

    it('inserts a timed stop before trailing untimed stops', async () => {
      const { service, repository } = makeService();
      const morning = { ...place('a', 0, 'Sáng'), startTime: '08:00' };
      const flexible = place('b', 1, 'Tự do');

      repository.findDay.mockResolvedValue(day([morning, flexible]));
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 2 })),
      );

      const result = (await service.addPlace(trip(), 'day-1', {
        expectedVersion: 1,
        id: 'lunch',
        name: 'Ăn trưa',
        startTime: '12:00',
      })) as { places: ItineraryPlace[] };

      expect(result.places.map((entry) => [entry.id, entry.position])).toEqual([
        ['a', 0],
        ['lunch', 1],
        ['b', 2],
      ]);
    });

    it('returns 409 with the current version when the day moved on', async () => {
      const { service, repository } = makeService();
      repository.findDay
        .mockResolvedValueOnce(day([place('a', 0)]))
        .mockResolvedValueOnce(day([place('a', 0)], { version: 4 }));
      repository.replacePlaces.mockResolvedValue(null);

      await expectVersionConflict(
        service.addPlace(trip(), 'day-1', {
          expectedVersion: 1,
          name: 'Mới',
        }),
        4,
      );
    });

    it('rejects a stop id that already exists in the day', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([place('a', 0)]));

      await expectApiError(
        service.addPlace(trip(), 'day-1', {
          expectedVersion: 1,
          id: 'a',
        }),
        409,
        'PLACE_ALREADY_EXISTS',
      );
    });

    it('rejects a stop id that already exists in another day of the trip', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([place('a', 0)]));
      repository.hasPlaceId.mockResolvedValueOnce(true);

      await expectApiError(
        service.addPlace(trip(), 'day-1', {
          expectedVersion: 1,
          id: 'stop-on-day-2',
        }),
        409,
        'PLACE_ALREADY_EXISTS',
      );
      expect(repository.hasPlaceId).toHaveBeenCalledWith(
        'trip-1',
        'stop-on-day-2',
      );
    });

    it('validates the start and end times', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([]));

      await expectApiError(
        service.addPlace(trip(), 'day-1', {
          expectedVersion: 1,
          startTime: '11:00',
          endTime: '09:00',
        }),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('returns 404 for an unknown day', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(null);

      await expectApiError(
        service.addPlace(trip(), 'day-9', {
          expectedVersion: 1,
        }),
        404,
        'ITINERARY_DAY_NOT_FOUND',
      );
    });

    it('refuses to edit a completed trip', async () => {
      const { service } = makeService();

      await expectApiError(
        service.addPlace(trip({ status: TripStatus.Completed }), 'day-1', {
          expectedVersion: 1,
        }),
        403,
        'TRIP_EDIT_FORBIDDEN',
      );
    });
  });

  describe('updatePlace', () => {
    it('keeps the id from the route and merges omitted fields', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0, 'Cũ'), place('b', 1)]),
      );
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 2 })),
      );

      const result = (await service.updatePlace(trip(), 'day-1', 'a', {
        expectedVersion: 1,
        id: 'hijacked',
        name: 'Mới',
      })) as { places: ItineraryPlace[] };

      expect(result.places[0]).toMatchObject({ id: 'a', name: 'Mới' });
      expect(result.places.some((entry) => entry.id === 'hijacked')).toBe(
        false,
      );
    });

    it('returns 404 for an unknown stop', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([place('a', 0)]));

      await expectApiError(
        service.updatePlace(trip(), 'day-1', 'missing', {
          expectedVersion: 1,
        }),
        404,
        'PLACE_NOT_FOUND',
      );
    });

    it('accepts empty strings for startTime and endTime in UpdateTripPlaceDto to clear stored times', async () => {
      const onlyStart = plainToInstance(UpdateTripPlaceDto, {
        expectedVersion: 1,
        startTime: '09:00',
        endTime: '',
      });
      const cleared = plainToInstance(UpdateTripPlaceDto, {
        expectedVersion: 1,
        startTime: '',
        endTime: '',
      });
      const invalid = plainToInstance(UpdateTripPlaceDto, {
        expectedVersion: 1,
        startTime: '25:99',
      });

      expect(await validate(onlyStart)).toHaveLength(0);
      expect(await validate(cleared)).toHaveLength(0);
      expect(await validate(invalid)).not.toHaveLength(0);
    });
  });

  describe('removePlace', () => {
    it('renumbers the remaining stops from zero', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0), place('b', 1), place('c', 2)]),
      );
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 2 })),
      );

      const result = (await service.removePlace(trip(), 'day-1', 'b', 1)) as {
        places: ItineraryPlace[];
      };

      expect(result.places.map((entry) => [entry.id, entry.position])).toEqual([
        ['a', 0],
        ['c', 1],
      ]);
    });
  });

  describe('reorder', () => {
    it('applies the requested order and renumbers positions', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0), place('b', 1), place('c', 2)]),
      );
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 2 })),
      );

      const result = (await service.reorder(
        trip(),
        'day-1',
        ['c', 'a', 'b'],
        1,
      )) as {
        places: ItineraryPlace[];
      };

      expect(result.places.map((entry) => [entry.id, entry.position])).toEqual([
        ['c', 0],
        ['a', 1],
        ['b', 2],
      ]);
    });

    it('rejects an order that misses a stop', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0), place('b', 1), place('c', 2)]),
      );

      const error = await service.reorder(trip(), 'day-1', ['a', 'b'], 1).then(
        () => null,
        (caught: ApiError) => caught,
      );

      expect(error).toMatchObject({
        status: 400,
        code: 'PLACE_ORDER_MISMATCH',
      });
      expect(error?.errors?.placeIds).toContain('Missing stop: c.');
      expect(repository.replacePlaces).not.toHaveBeenCalled();
    });

    it('rejects an order with an unknown stop', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([place('a', 0), place('b', 1)]));

      const error = await service
        .reorder(trip(), 'day-1', ['a', 'b', 'z'], 1)
        .then(
          () => null,
          (caught: ApiError) => caught,
        );

      expect(error).toMatchObject({
        status: 400,
        code: 'PLACE_ORDER_MISMATCH',
      });
      expect(error?.errors?.placeIds).toContain('Unknown stop: z.');
    });

    it('rejects a duplicated stop id', async () => {
      const { service, repository } = makeService();
      repository.findDay.mockResolvedValue(day([place('a', 0), place('b', 1)]));

      await expectApiError(
        service.reorder(trip(), 'day-1', ['a', 'a'], 1),
        400,
        'PLACE_ORDER_MISMATCH',
      );
    });

    it('returns 409 when the day version is stale', async () => {
      const { service, repository } = makeService();
      repository.findDay
        .mockResolvedValueOnce(day([place('a', 0)]))
        .mockResolvedValueOnce(day([place('a', 0)], { version: 3 }));
      repository.replacePlaces.mockResolvedValue(null);

      await expectVersionConflict(
        service.reorder(trip(), 'day-1', ['a'], 1),
        3,
      );
    });
  });

  describe('finalize, history, and restore', () => {
    it('finalizes a day, records a revision, and blocks edits while finalized', async () => {
      const { service, repository, revisions } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0)], { version: 2, isFinalized: false }),
      );
      repository.setFinalized.mockResolvedValue(
        day([place('a', 0)], {
          version: 3,
          isFinalized: true,
          finalizedAt: new Date('2026-12-26T15:00:00.000Z'),
          finalizedBy: 'owner-1',
          finalizedByName: 'Thành viên',
        }),
      );

      const finalized = (await service.finalizeDay(
        trip(),
        'day-1',
        2,
        'owner-1',
      )) as { version: number; isFinalized: boolean };

      expect(finalized.isFinalized).toBe(true);
      expect(finalized.version).toBe(3);
      expect(revisions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: ItineraryRevisionAction.DayFinalized,
          version: 3,
        }),
      );

      repository.findDay.mockResolvedValueOnce(
        day([place('a', 0)], { version: 3, isFinalized: true }),
      );
      await expectApiError(
        service.addPlace(trip(), 'day-1', {
          expectedVersion: 3,
          name: 'Blocked',
        }),
        403,
        'DAY_FINALIZED',
      );
    });

    it('unfinalizes a finalized day and records a revision', async () => {
      const { service, repository, revisions } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0)], { version: 3, isFinalized: true }),
      );
      repository.setFinalized.mockResolvedValue(
        day([place('a', 0)], { version: 4, isFinalized: false }),
      );

      const unlocked = (await service.unfinalizeDay(
        trip(),
        'day-1',
        3,
        'owner-1',
      )) as { version: number; isFinalized: boolean };

      expect(unlocked.isFinalized).toBe(false);
      expect(unlocked.version).toBe(4);
      expect(revisions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: ItineraryRevisionAction.DayUnfinalized,
          version: 4,
        }),
      );
    });

    it('returns paginated day history', async () => {
      const { service, repository, revisions } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0)], { version: 3 }),
      );
      revisions.findPage.mockResolvedValue({
        total: 7,
        items: [
          {
            _id: { toString: () => 'rev-1' },
            tripId: 'trip-1',
            dayId: 'day-1',
            version: 3,
            action: ItineraryRevisionAction.PlaceAdded,
            actorId: 'u1',
            actorName: 'Dũng',
            summary: 'Thêm điểm "Hồ Xuân Hương"',
            details: { placeId: 'a' },
            snapshotPlaces: [place('a', 0)],
            createdAt: new Date('2026-12-26T15:00:00.000Z'),
          },
        ],
      });

      const page = await service.history(trip(), 'day-1', 2, 5);

      expect(revisions.findPage).toHaveBeenCalledWith('trip-1', 'day-1', 2, 5);
      expect(page).toMatchObject({
        page: 2,
        limit: 5,
        total: 7,
        totalPages: 2,
      });
      expect(page.items).toHaveLength(1);
      expect(page.items[0]).toMatchObject({
        id: 'rev-1',
        version: 3,
        actorName: 'Dũng',
        placeCount: 1,
      });
    });

    it('restores a previous revision snapshot and writes a day_restored revision', async () => {
      const { service, repository, revisions } = makeService();
      repository.findDay.mockResolvedValue(
        day([place('a', 0), place('b', 1)], { version: 4, isFinalized: false }),
      );
      revisions.findByVersion.mockResolvedValue({
        version: 2,
        snapshotPlaces: [place('a', 0, 'Hồ Xuân Hương')],
      });
      repository.replacePlaces.mockImplementation(
        (_tripId: string, _dayId: string, _version: number, places) =>
          Promise.resolve(day(places as ItineraryPlace[], { version: 5 })),
      );

      const restored = (await service.restoreRevision(
        trip(),
        'day-1',
        2,
        4,
        'u1',
      )) as { version: number; places: ItineraryPlace[] };

      expect(restored.version).toBe(5);
      expect(restored.places).toHaveLength(1);
      expect(restored.places[0]).toMatchObject({
        id: 'a',
        name: 'Hồ Xuân Hương',
        position: 0,
      });
      expect(revisions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          action: ItineraryRevisionAction.DayRestored,
          version: 5,
          details: { restoredFromVersion: 2, placeCount: 1 },
        }),
      );
    });
  });
});
