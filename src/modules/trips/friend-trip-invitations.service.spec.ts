import { ApiError } from '../../common/errors/api-error';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { FriendsRepository } from '../friends/friends.repository';
import { NotificationsService } from '../notifications/notifications.service';
import { UserDocument } from '../users/user.schema';
import { UsersRepository } from '../users/users.repository';
import { FriendTripInvitationDocument } from './friend-trip-invitation.schema';
import {
  FriendTripInvitationsRepository,
  NewFriendTripInvitation,
} from './friend-trip-invitations.repository';
import { FriendTripInvitationsService } from './friend-trip-invitations.service';
import { Trip, TripDocument } from './trip.schema';
import { TripsRepository } from './trips.repository';

const OWNER = '665f1c2b9a1e4b0000000001';
const FRIEND = '665f1c2b9a1e4b0000000002';
const RIVAL = '665f1c2b9a1e4b0000000003';

const trip = (overrides: Partial<Trip> = {}): TripDocument =>
  ({
    id: 'trip-1',
    ownerId: OWNER,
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
  }) as unknown as TripDocument;

const invitation = (
  overrides: Partial<FriendTripInvitationDocument> = {},
): FriendTripInvitationDocument =>
  ({
    id: 'invite-1',
    tripId: 'trip-1',
    senderId: OWNER,
    recipientId: FRIEND,
    expiresAt: new Date(Date.now() + 86_400_000),
    accepted: false,
    round: 'round-1',
    ...overrides,
  }) as unknown as FriendTripInvitationDocument;

const user = (id: string, displayName: string | null): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id}@travelbag.app`,
    displayName,
  }) as unknown as UserDocument;

const build = () => {
  const trips = {
    findById: jest.fn(),
    updateWithVersion: jest.fn(),
  } as unknown as TripsRepository;
  const friendships = { get: jest.fn() } as unknown as FriendsRepository;
  const users = { findById: jest.fn() } as unknown as UsersRepository;
  const invitations = {
    get: jest.fn(),
    list: jest.fn(),
    save: jest.fn(),
    markAccepted: jest.fn(),
    delete: jest.fn(),
  } as unknown as FriendTripInvitationsRepository;
  const notifications = {
    dispatch: jest.fn().mockResolvedValue(true),
  } as unknown as NotificationsService;

  return {
    service: new FriendTripInvitationsService(
      trips,
      friendships,
      users,
      invitations,
      notifications,
    ),
    trips: trips as unknown as {
      findById: jest.Mock;
      updateWithVersion: jest.Mock;
    },
    friendships: friendships as unknown as { get: jest.Mock },
    users: users as unknown as { findById: jest.Mock },
    invitations: invitations as unknown as {
      get: jest.Mock;
      list: jest.Mock;
      save: jest.Mock<Promise<void>, [NewFriendTripInvitation]>;
      markAccepted: jest.Mock;
      delete: jest.Mock;
    },
    notifications: notifications as unknown as { dispatch: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('FriendTripInvitationsService', () => {
  describe('send', () => {
    it('rejects a non-owner even on a visible trip', async () => {
      const { service } = build();

      await expectApiError(
        service.send(trip(), RIVAL, FRIEND),
        403,
        'TRIP_OWNER_REQUIRED',
      );
    });

    it('requires an accepted friendship', async () => {
      const { service, friendships } = build();
      friendships.get.mockResolvedValue({ accepted: false });

      await expectApiError(
        service.send(trip(), OWNER, FRIEND),
        403,
        'FRIEND_REQUIRED',
      );
    });

    it('requires a friendship that exists at all', async () => {
      const { service, friendships } = build();
      friendships.get.mockResolvedValue(null);

      await expectApiError(
        service.send(trip(), OWNER, FRIEND),
        403,
        'FRIEND_REQUIRED',
      );
    });

    it('does nothing when the friend is already a member', async () => {
      const { service, friendships, invitations } = build();
      friendships.get.mockResolvedValue({ accepted: true });
      invitations.get.mockResolvedValue(null);

      await expect(
        service.send(
          trip({
            members: [
              { userId: FRIEND, role: TripRole.Member, joinedAt: new Date() },
            ],
          }),
          OWNER,
          FRIEND,
        ),
      ).resolves.toBeUndefined();
      expect(invitations.save).not.toHaveBeenCalled();
    });

    it('creates a fresh invitation round', async () => {
      const { service, friendships, invitations } = build();
      friendships.get.mockResolvedValue({ accepted: true });
      invitations.get.mockResolvedValue(null);

      await service.send(trip(), OWNER, FRIEND);

      expect(invitations.save).toHaveBeenCalledWith(
        expect.objectContaining({
          tripId: 'trip-1',
          senderId: OWNER,
          recipientId: FRIEND,
          accepted: false,
          round: expect.stringMatching(/^[a-f0-9]{32}$/) as string,
        }),
      );
    });

    it('extends a pending invitation without starting a new round', async () => {
      const { service, friendships, invitations } = build();
      friendships.get.mockResolvedValue({ accepted: true });
      invitations.get.mockResolvedValue(invitation({ round: 'keep-me' }));

      await service.send(trip(), OWNER, FRIEND);

      expect(invitations.save).toHaveBeenCalledWith(
        expect.objectContaining({ round: 'keep-me', accepted: false }),
      );
    });

    it('starts a new round when the old invitation was accepted', async () => {
      const { service, friendships, invitations } = build();
      friendships.get.mockResolvedValue({ accepted: true });
      invitations.get.mockResolvedValue(
        invitation({ round: 'old-round', accepted: true }),
      );

      await service.send(trip(), OWNER, FRIEND);

      const saved = invitations.save.mock.calls[0][0];
      expect(saved.round).not.toBe('old-round');
      expect(saved.accepted).toBe(false);
    });

    it('starts a new round when the old invitation expired', async () => {
      const { service, friendships, invitations } = build();
      friendships.get.mockResolvedValue({ accepted: true });
      invitations.get.mockResolvedValue(
        invitation({
          round: 'old-round',
          expiresAt: new Date(Date.now() - 1000),
        }),
      );

      await service.send(trip(), OWNER, FRIEND);

      const saved = invitations.save.mock.calls[0][0];
      expect(saved.round).not.toBe('old-round');
    });
  });

  describe('list', () => {
    it('skips accepted, expired, joined, missing and owner-changed rows', async () => {
      const { service, trips, users, invitations } = build();
      invitations.list.mockResolvedValue([
        invitation({ id: 'ok', tripId: 'trip-1' }),
        invitation({ id: 'accepted', accepted: true }),
        invitation({ id: 'expired', expiresAt: new Date(Date.now() - 1) }),
        invitation({ id: 'joined', tripId: 'trip-2' }),
        invitation({ id: 'missing', tripId: 'trip-3' }),
        invitation({ id: 'moved', tripId: 'trip-4' }),
      ]);
      trips.findById.mockImplementation((id: string) => {
        if (id === 'trip-3') return Promise.resolve(null);
        if (id === 'trip-4') return Promise.resolve(trip({ ownerId: RIVAL }));
        if (id === 'trip-2') {
          return Promise.resolve(
            trip({
              id,
              members: [
                { userId: FRIEND, role: TripRole.Member, joinedAt: new Date() },
              ],
            }),
          );
        }
        return Promise.resolve(trip({ id }));
      });
      users.findById.mockResolvedValue(user(OWNER, 'Owner'));

      const result = await service.list(FRIEND);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'ok',
        tripId: 'trip-1',
        tripName: 'Đà Lạt 3 ngày',
        organizer: 'Owner',
        startDate: '2026-12-14',
        numberOfDays: 3,
      });
    });

    it('falls back to the organizer email prefix', async () => {
      const { service, trips, users, invitations } = build();
      invitations.list.mockResolvedValue([invitation()]);
      trips.findById.mockResolvedValue(trip());
      users.findById.mockResolvedValue(user(OWNER, null));

      const result = await service.list(FRIEND);

      expect(result[0].organizer).toBe(`${OWNER}@travelbag.app`.split('@')[0]);
    });
  });

  describe('accept', () => {
    it('returns 404 when the invitation does not exist', async () => {
      const { service, invitations } = build();
      invitations.get.mockResolvedValue(null);

      await expectApiError(
        service.accept(FRIEND, 'nope'),
        404,
        'INVITATION_UNAVAILABLE',
      );
    });

    it('returns 404 when expired', async () => {
      const { service, invitations } = build();
      invitations.get.mockResolvedValue(
        invitation({ expiresAt: new Date(Date.now() - 1) }),
      );

      await expectApiError(
        service.accept(FRIEND, 'invite-1'),
        404,
        'INVITATION_UNAVAILABLE',
      );
    });

    it('returns 404 when the trip is gone', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation());
      trips.findById.mockResolvedValue(null);

      await expectApiError(
        service.accept(FRIEND, 'invite-1'),
        404,
        'INVITATION_UNAVAILABLE',
      );
    });

    it('returns 404 when the owner changed', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation());
      trips.findById.mockResolvedValue(trip({ ownerId: RIVAL }));

      await expectApiError(
        service.accept(FRIEND, 'invite-1'),
        404,
        'INVITATION_UNAVAILABLE',
      );
    });

    it('is idempotent for an existing member', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation());
      trips.findById.mockResolvedValue(
        trip({
          members: [
            { userId: FRIEND, role: TripRole.Member, joinedAt: new Date() },
          ],
        }),
      );

      await expect(service.accept(FRIEND, 'invite-1')).resolves.toEqual({
        tripId: 'trip-1',
      });
      expect(trips.updateWithVersion).not.toHaveBeenCalled();
    });

    it('rejects an already accepted invitation when membership was removed', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation({ accepted: true }));
      trips.findById.mockResolvedValue(trip());

      await expectApiError(
        service.accept(FRIEND, 'invite-1'),
        404,
        'INVITATION_UNAVAILABLE',
      );
    });

    it('rejects a full trip', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation());
      trips.findById.mockResolvedValue(
        trip({
          members: Array.from({ length: 99 }, (_, index) => ({
            userId: `member-${index}`,
            role: TripRole.Member,
            joinedAt: new Date(),
          })),
        }),
      );

      await expectApiError(
        service.accept(FRIEND, 'invite-1'),
        409,
        'TRIP_FULL',
      );
    });

    it('returns 409 when the trip changes during accept', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation());
      trips.findById.mockResolvedValue(trip());
      trips.updateWithVersion.mockResolvedValue(null);

      await expectApiError(
        service.accept(FRIEND, 'invite-1'),
        409,
        'TRIP_VERSION_CONFLICT',
      );
      expect(invitations.markAccepted).not.toHaveBeenCalled();
    });

    it('adds the recipient and marks the invitation accepted', async () => {
      const { service, trips, invitations } = build();
      invitations.get.mockResolvedValue(invitation());
      trips.findById.mockResolvedValue(trip({ version: 4 }));
      trips.updateWithVersion.mockResolvedValue(trip({ version: 5 }));

      await expect(service.accept(FRIEND, 'invite-1')).resolves.toEqual({
        tripId: 'trip-1',
      });

      expect(trips.updateWithVersion).toHaveBeenCalledWith('trip-1', 4, {
        members: [
          expect.objectContaining({
            userId: FRIEND,
            role: TripRole.Member,
          }),
        ],
      });
      expect(invitations.markAccepted).toHaveBeenCalledWith('invite-1', FRIEND);
    });
  });

  describe('decline', () => {
    it('deletes the invitation for the caller only', async () => {
      const { service, invitations } = build();

      await expect(
        service.decline(FRIEND, 'invite-1'),
      ).resolves.toBeUndefined();
      expect(invitations.delete).toHaveBeenCalledWith('invite-1', FRIEND);
    });
  });
});
