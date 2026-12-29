import { ApiError } from '../../common/errors/api-error';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ChangeRequestAction,
  ChangeRequestStatus,
  ItineraryChangeRequestDocument,
} from './itinerary-change-request.schema';
import { ItineraryChangeRequestsRepository } from './itinerary-change-requests.repository';
import { ItineraryDayDocument, ItineraryPlace } from './itinerary-day.schema';
import { ItineraryProposalsService } from './itinerary-proposals.service';
import { ItineraryRepository } from './itinerary.repository';
import { ItineraryService } from './itinerary.service';
import { Trip } from './trip.schema';

const OWNER = '665f1c2b9a1e4b0000000001';
const EDITOR = '665f1c2b9a1e4b0000000002';
const MEMBER = '665f1c2b9a1e4b0000000003';

const samplePlace = (): ItineraryPlace => ({
  id: 'stop-1',
  dayId: 'day-1',
  position: 0,
  name: 'Hồ Xuân Hương',
  note: null,
  provider: PlaceProvider.Manual,
  providerPlaceId: null,
  placeId: null,
  address: null,
  latitude: null,
  longitude: null,
  photo: null,
  startTime: '08:00',
  endTime: '09:30',
  activity: null,
  createdAt: new Date('2026-12-28T00:00:00.000Z'),
  updatedAt: new Date('2026-12-28T00:00:00.000Z'),
});

const sampleTrip = (overrides: Partial<Trip> = {}): Trip => ({
  id: 'trip-1',
  ownerId: OWNER,
  members: [
    { userId: EDITOR, role: TripRole.Editor, joinedAt: new Date() },
    { userId: MEMBER, role: TripRole.Member, joinedAt: new Date() },
  ],
  invitation: null,
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-18',
  numberOfDays: 3,
  destinations: [],
  note: null,
  requireApproval: true,
  status: TripStatus.Draft,
  startedAt: null,
  completedAt: null,
  version: 1,
  ...overrides,
});

const sampleDay = (): ItineraryDayDocument =>
  ({
    tripId: 'trip-1',
    dayId: 'day-1',
    dayNumber: 1,
    date: '2026-12-18',
    version: 2,
    isFinalized: false,
    places: [samplePlace()],
  }) as unknown as ItineraryDayDocument;

const makeProposal = (
  overrides: Partial<ItineraryChangeRequestDocument> = {},
): ItineraryChangeRequestDocument =>
  ({
    id: 'cr_1234',
    tripId: 'trip-1',
    dayId: 'day-1',
    dayNumber: 1,
    proposerId: EDITOR,
    proposerName: 'Minh',
    action: ChangeRequestAction.PlaceAdded,
    summary: 'Đề xuất thêm "Quán bánh căn" (10:00–11:00)',
    reason: 'Gần trung tâm',
    payload: {
      name: 'Quán bánh căn',
      startTime: '10:00',
      endTime: '11:00',
    },
    baseVersion: 2,
    status: ChangeRequestStatus.Pending,
    votes: [],
    reviewedBy: null,
    reviewedByName: null,
    reviewNote: null,
    reviewedAt: null,
    createdAt: new Date('2026-12-28T01:00:00.000Z'),
    ...overrides,
  }) as unknown as ItineraryChangeRequestDocument;

const build = () => {
  const proposalsRepo = {
    create: jest.fn(),
    listByDay: jest.fn(),
    findOne: jest.fn(),
    findPendingByProposer: jest.fn().mockResolvedValue([]),
    deleteByIds: jest.fn().mockResolvedValue(0),
    setVote: jest.fn(),
    updateStatus: jest.fn(),
    deleteByTrip: jest.fn(),
  } as unknown as ItineraryChangeRequestsRepository;

  const itineraryRepo = {
    findDay: jest.fn().mockResolvedValue(sampleDay()),
  } as unknown as ItineraryRepository;

  const itineraryService = {
    addPlace: jest.fn(),
    updatePlace: jest.fn(),
    removePlace: jest.fn(),
    reorder: jest.fn(),
  } as unknown as ItineraryService;

  const notifications = {
    dispatch: jest.fn().mockResolvedValue(true),
    retract: jest.fn().mockResolvedValue(1),
  } as unknown as NotificationsService;

  return {
    service: new ItineraryProposalsService(
      proposalsRepo,
      itineraryRepo,
      itineraryService,
      undefined,
      notifications,
    ),
    proposalsRepo: proposalsRepo as unknown as {
      create: jest.Mock;
      listByDay: jest.Mock;
      findOne: jest.Mock;
      findPendingByProposer: jest.Mock;
      deleteByIds: jest.Mock;
      setVote: jest.Mock;
      updateStatus: jest.Mock;
    },
    itineraryService: itineraryService as unknown as {
      addPlace: jest.Mock;
      updatePlace: jest.Mock;
      removePlace: jest.Mock;
      reorder: jest.Mock;
    },
    notifications: notifications as unknown as {
      dispatch: jest.Mock;
      retract: jest.Mock;
    },
  };
};

describe('ItineraryProposalsService', () => {
  it('creates a pending proposal and notifies other members including the owner', async () => {
    const { service, proposalsRepo, notifications } = build();
    proposalsRepo.create.mockImplementation((entry: Record<string, unknown>) =>
      Promise.resolve(
        makeProposal({
          ...entry,
          votes: [],
          status: ChangeRequestStatus.Pending,
        }),
      ),
    );

    const created = await service.create(sampleTrip(), 'day-1', EDITOR, {
      action: ChangeRequestAction.PlaceAdded,
      payload: { name: 'Quán bánh căn', startTime: '10:00', endTime: '11:00' },
      reason: 'Gần trung tâm',
      baseVersion: 2,
    });

    expect(created.status).toBe(ChangeRequestStatus.Pending);
    expect(created.summary).toContain('Quán bánh căn');
    expect(notifications.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: OWNER,
        actorId: EDITOR,
        kind: NotificationKind.ChangeRequestCreated,
      }),
    );
  });

  it('records group votes and computes approval percentage', async () => {
    const { service, proposalsRepo } = build();
    proposalsRepo.findOne.mockResolvedValue(makeProposal());
    proposalsRepo.setVote.mockResolvedValue(
      makeProposal({
        votes: [
          {
            userId: MEMBER,
            userName: 'An',
            value: 'up',
            votedAt: new Date(),
          },
          {
            userId: OWNER,
            userName: 'Dũng',
            value: 'up',
            votedAt: new Date(),
          },
        ],
      }),
    );

    const voted = await service.vote(
      sampleTrip(),
      'day-1',
      'cr_1234',
      MEMBER,
      'up',
    );

    expect(voted.upVotes).toBe(2);
    expect(voted.downVotes).toBe(0);
    expect(voted.approvalPercent).toBe(100);
    expect(voted.myVote).toBe('up');
  });

  it('allows only owner to approve a proposal and applies the change via ItineraryService', async () => {
    const { service, proposalsRepo, itineraryService, notifications } = build();
    proposalsRepo.findOne.mockResolvedValue(makeProposal());

    await expect(
      service.approve(sampleTrip(), 'day-1', 'cr_1234', EDITOR, {}),
    ).rejects.toMatchObject<Partial<ApiError>>({
      status: 403,
      code: 'TRIP_OWNER_REQUIRED',
    });

    itineraryService.addPlace.mockResolvedValue({
      id: 'day-1',
      version: 3,
      places: [samplePlace()],
    });
    proposalsRepo.updateStatus.mockResolvedValue(
      makeProposal({
        status: ChangeRequestStatus.Approved,
        reviewedBy: OWNER,
        reviewedByName: 'Dũng',
        reviewNote: 'Duyệt luôn',
      }),
    );

    const result = await service.approve(
      sampleTrip(),
      'day-1',
      'cr_1234',
      OWNER,
      {
        reviewNote: 'Duyệt luôn',
      },
    );

    expect(itineraryService.addPlace).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'trip-1' }),
      'day-1',
      expect.objectContaining({
        name: 'Quán bánh căn',
        expectedVersion: 2,
      }),
      OWNER,
    );
    expect(result.proposal.status).toBe(ChangeRequestStatus.Approved);
    expect(notifications.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: EDITOR,
        actorId: OWNER,
        kind: NotificationKind.ChangeRequestApproved,
      }),
    );
  });

  it('retracts proposal-created notifications when a pending proposal is cancelled', async () => {
    const { service, proposalsRepo, notifications } = build();
    proposalsRepo.findOne.mockResolvedValue(makeProposal());
    proposalsRepo.updateStatus.mockResolvedValue(
      makeProposal({ status: ChangeRequestStatus.Cancelled }),
    );

    await service.cancel(sampleTrip(), 'day-1', 'cr_1234', EDITOR);

    expect(proposalsRepo.updateStatus).toHaveBeenCalledWith(
      'trip-1',
      'day-1',
      'cr_1234',
      expect.objectContaining({ status: ChangeRequestStatus.Cancelled }),
    );
    expect(notifications.retract).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          recipientId: OWNER,
          actorId: EDITOR,
          kind: NotificationKind.ChangeRequestCreated,
          tripId: 'trip-1',
          dedupeKey: 'proposal-created:cr_1234',
        }),
        expect.objectContaining({
          recipientId: MEMBER,
          actorId: EDITOR,
          kind: NotificationKind.ChangeRequestCreated,
          tripId: 'trip-1',
          dedupeKey: 'proposal-created:cr_1234',
        }),
      ]),
    );
  });

  it('replaces earlier pending proposals on the same place and retracts old notifications', async () => {
    const { service, proposalsRepo, notifications } = build();
    const olderUpdate = makeProposal({
      id: 'cr_old_edit',
      action: ChangeRequestAction.PlaceUpdated,
      payload: { placeId: 'stop-1', updates: { startTime: '09:00' } },
    });
    const unrelatedAdd = makeProposal({
      id: 'cr_other_add',
      action: ChangeRequestAction.PlaceAdded,
      payload: { name: 'Chợ đêm Đà Lạt' },
    });
    proposalsRepo.findPendingByProposer.mockResolvedValue([
      olderUpdate,
      unrelatedAdd,
    ]);
    proposalsRepo.deleteByIds.mockResolvedValue(1);
    proposalsRepo.create.mockImplementation((entry: Record<string, unknown>) =>
      Promise.resolve(
        makeProposal({
          ...entry,
          status: ChangeRequestStatus.Pending,
        }),
      ),
    );

    const created = await service.create(sampleTrip(), 'day-1', EDITOR, {
      action: ChangeRequestAction.PlaceUpdated,
      payload: { placeId: 'stop-1', updates: { startTime: '10:00' } },
      baseVersion: 2,
    });

    expect(created.supersededCount).toBe(1);
    expect(proposalsRepo.deleteByIds).toHaveBeenCalledWith('trip-1', 'day-1', [
      'cr_old_edit',
    ]);
    expect(notifications.retract).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          recipientId: OWNER,
          actorId: EDITOR,
          dedupeKey: 'proposal-created:cr_old_edit',
        }),
      ]),
    );
    expect(notifications.dispatch).toHaveBeenCalled();
  });

  it('replaces earlier pending reorder proposals from the same user so only the latest order is sent', async () => {
    const { service, proposalsRepo, notifications } = build();
    proposalsRepo.findPendingByProposer.mockResolvedValue([
      makeProposal({
        id: 'cr_old_reorder',
        action: ChangeRequestAction.PlacesReordered,
        payload: { placeIds: ['stop-1'] },
      }),
    ]);
    proposalsRepo.create.mockImplementation((entry: Record<string, unknown>) =>
      Promise.resolve(makeProposal(entry)),
    );

    const created = await service.create(sampleTrip(), 'day-1', EDITOR, {
      action: ChangeRequestAction.PlacesReordered,
      payload: { placeIds: ['stop-1'] },
      baseVersion: 2,
    });

    expect(created.supersededCount).toBe(1);
    expect(proposalsRepo.deleteByIds).toHaveBeenCalledWith('trip-1', 'day-1', [
      'cr_old_reorder',
    ]);
    expect(notifications.retract).toHaveBeenCalled();
  });

  it('blocks direct ItineraryService edits by non-owners when requireApproval is enabled', async () => {
    const repo = {
      findDay: jest.fn(),
    } as unknown as ItineraryRepository;
    const directService = new ItineraryService(repo);

    await expect(
      directService.addPlace(
        sampleTrip({ requireApproval: true }),
        'day-1',
        { expectedVersion: 2, name: 'Bypass' },
        EDITOR,
      ),
    ).rejects.toMatchObject<Partial<ApiError>>({
      status: 403,
      code: 'APPROVAL_REQUIRED',
    });
  });
});
