import { ApiError } from '../../common/errors/api-error';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { Trip, TripDocument } from './trip.schema';
import { TripSharingService } from './trip-sharing.service';
import { TripsRepository } from './trips.repository';
import { MediaService } from '../media/media.service';
import { UsersRepository } from '../users/users.repository';

type UserRow = {
  _id: { toString(): string };
  email: string;
  displayName: string | null;
  avatarPhotoId?: string | null;
};

const user = (
  id: string,
  displayName: string | null = null,
  avatarPhotoId: string | null = null,
): UserRow => ({
  _id: { toString: () => id },
  email: `${id}@travelbag.app`,
  displayName,
  avatarPhotoId,
});

const trip = (overrides: Partial<Trip> = {}): TripDocument =>
  ({
    id: 'trip-1',
    ownerId: 'owner',
    members: [
      { userId: 'editor', role: TripRole.Editor, joinedAt: new Date() },
    ],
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

const makeService = () => {
  const trips = {
    updateWithVersion: jest.fn(),
  } as unknown as TripsRepository;
  const users = {
    findById: jest.fn(),
    findByNormalizedEmail: jest.fn(),
  } as unknown as UsersRepository;
  const media = {
    optional: jest.fn(),
  } as unknown as MediaService;

  return {
    service: new TripSharingService(trips, users, undefined, media),
    trips: trips as unknown as { updateWithVersion: jest.Mock },
    users: users as unknown as {
      findById: jest.Mock;
      findByNormalizedEmail: jest.Mock;
    },
    media: media as unknown as { optional: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('TripSharingService', () => {
  describe('members', () => {
    it('lists the owner first and marks the caller', async () => {
      const { service, users, trips } = makeService();
      users.findById.mockImplementation((id: string) =>
        Promise.resolve(
          id === 'owner' ? user('owner', 'Owner') : user('editor', null),
        ),
      );

      const result = await service.members(trip(), 'editor');

      expect(result.members).toEqual([
        {
          userId: 'owner',
          name: 'Owner',
          avatarUrl: null,
          role: TripRole.Owner,
          isYou: false,
        },
        {
          userId: 'editor',
          name: 'editor',
          avatarUrl: null,
          role: TripRole.Editor,
          isYou: true,
        },
      ]);
      expect(result.invitationExpiresAt).toBeNull();
      expect(trips.updateWithVersion).not.toHaveBeenCalled();
    });

    it('resolves member avatarUrl when avatarPhotoId is set', async () => {
      const { service, users, media } = makeService();
      users.findById.mockImplementation((id: string) =>
        Promise.resolve(
          id === 'owner'
            ? user('owner', 'Owner', 'owner-avatar.jpg')
            : user('editor', 'Editor', null),
        ),
      );
      media.optional.mockResolvedValue({
        id: 'owner-avatar.jpg',
        url: 'https://cdn.example/owner.jpg',
        thumbnailUrl: 'https://cdn.example/owner-thumb.jpg',
      });

      const result = await service.members(trip(), 'owner');

      expect(media.optional).toHaveBeenCalledWith('owner', 'owner-avatar.jpg');
      expect(result.members[0].avatarUrl).toBe(
        'https://cdn.example/owner-thumb.jpg',
      );
      expect(result.members[1].avatarUrl).toBeNull();
    });

    it('only exposes the invitation expiry to the owner', async () => {
      const { service, users } = makeService();
      users.findById.mockResolvedValue(user('owner', 'Owner'));
      const expiresAt = new Date(Date.now() + 86_400_000);

      const ownerView = await service.members(
        trip({ invitation: { tokenHash: 'hash', expiresAt } }),
        'owner',
      );
      const memberView = await service.members(
        trip({ invitation: { tokenHash: 'hash', expiresAt } }),
        'editor',
      );

      expect(ownerView.invitationExpiresAt).toBe(expiresAt);
      expect(memberView.invitationExpiresAt).toBeNull();
    });
  });

  describe('inviteByEmail', () => {
    it('rejects an actor who is not the owner', async () => {
      const { service } = makeService();

      await expectApiError(
        service.inviteByEmail(trip(), 'editor', {
          email: 'new@travelbag.app',
        }),
        403,
        'TRIP_OWNER_REQUIRED',
      );
    });

    it('returns 404 when no account uses the email', async () => {
      const { service, users } = makeService();
      users.findByNormalizedEmail.mockResolvedValue(null);

      await expectApiError(
        service.inviteByEmail(trip(), 'owner', {
          email: 'missing@travelbag.app',
        }),
        404,
        'USER_NOT_FOUND',
      );
    });

    it('normalizes the email before the lookup', async () => {
      const { service, users } = makeService();
      users.findByNormalizedEmail.mockResolvedValue(null);

      await expectApiError(
        service.inviteByEmail(trip(), 'owner', {
          email: '  Missing@TravelBag.App ',
        }),
        404,
        'USER_NOT_FOUND',
      );
      expect(users.findByNormalizedEmail).toHaveBeenCalledWith(
        'missing@travelbag.app',
      );
    });

    it('refuses an existing member and the owner', async () => {
      const { service, users } = makeService();
      users.findByNormalizedEmail.mockResolvedValueOnce(user('editor'));
      await expectApiError(
        service.inviteByEmail(trip(), 'owner', {
          email: 'editor@travelbag.app',
        }),
        409,
        'MEMBER_ALREADY_EXISTS',
      );

      users.findByNormalizedEmail.mockResolvedValueOnce(user('owner'));
      await expectApiError(
        service.inviteByEmail(trip(), 'owner', {
          email: 'owner@travelbag.app',
        }),
        409,
        'MEMBER_ALREADY_EXISTS',
      );
    });

    it('appends the found account with the requested role', async () => {
      const { service, users, trips } = makeService();
      users.findByNormalizedEmail.mockResolvedValue(user('new', 'New'));
      trips.updateWithVersion.mockImplementation((_id, _version, update) =>
        Promise.resolve(trip(update as Partial<Trip>)),
      );

      const result = await service.inviteByEmail(trip(), 'owner', {
        email: 'new@travelbag.app',
        role: TripRole.Editor,
      });

      expect(result).toEqual({
        userId: 'new',
        name: 'New',
        avatarUrl: null,
        role: TripRole.Editor,
        isYou: false,
      });
      const [, version, update] = trips.updateWithVersion.mock.calls[0] as [
        string,
        number,
        { members: Array<{ userId: string; role: TripRole }> },
      ];
      expect(version).toBe(1);
      expect(update.members.map((member) => member.userId)).toEqual([
        'editor',
        'new',
      ]);
      expect(update.members[1].role).toBe(TripRole.Editor);
    });

    it('returns 409 when the trip changed since it was read', async () => {
      const { service, users, trips } = makeService();
      users.findByNormalizedEmail.mockResolvedValue(user('new', 'New'));
      trips.updateWithVersion.mockResolvedValue(null);

      await expectApiError(
        service.inviteByEmail(trip(), 'owner', {
          email: 'new@travelbag.app',
        }),
        409,
        'TRIP_VERSION_CONFLICT',
      );
    });
  });

  describe('changeRole', () => {
    it('rejects roles other than editor or member', async () => {
      const { service } = makeService();

      await expectApiError(
        service.changeRole(trip(), 'owner', 'editor', {
          role: TripRole.Owner,
        }),
        400,
        'INVALID_TRIP_ROLE',
      );
    });

    it('returns 404 for an unknown member', async () => {
      const { service } = makeService();

      await expectApiError(
        service.changeRole(trip(), 'owner', 'missing', {
          role: TripRole.Member,
        }),
        404,
        'MEMBER_NOT_FOUND',
      );
    });

    it('persists the new role with the trip version', async () => {
      const { service, trips } = makeService();
      trips.updateWithVersion.mockResolvedValue(trip());

      await service.changeRole(trip(), 'owner', 'editor', {
        role: TripRole.Member,
      });

      const [, version, update] = trips.updateWithVersion.mock.calls[0] as [
        string,
        number,
        { members: Array<{ userId: string; role: TripRole }> },
      ];
      expect(version).toBe(1);
      expect(update.members[0]).toMatchObject({
        userId: 'editor',
        role: TripRole.Member,
      });
    });
  });

  describe('remove', () => {
    it('does not let the owner leave', async () => {
      const { service } = makeService();

      await expectApiError(
        service.remove(trip(), 'owner', 'owner'),
        400,
        'OWNER_CANNOT_LEAVE',
      );
    });

    it('does not let a member remove someone else', async () => {
      const { service } = makeService();

      await expectApiError(
        service.remove(trip(), 'editor', 'someone-else'),
        403,
        'TRIP_OWNER_REQUIRED',
      );
    });

    it('lets a member leave by removing themselves', async () => {
      const { service, trips } = makeService();
      trips.updateWithVersion.mockResolvedValue(trip());

      await service.remove(trip(), 'editor', 'editor');

      const [, , update] = trips.updateWithVersion.mock.calls[0] as [
        string,
        number,
        { members: Array<{ userId: string }>; invitation?: unknown },
      ];
      expect(update.members).toEqual([]);
      expect(update).not.toHaveProperty('invitation');
    });

    it('lets the owner remove a member and revokes the invitation', async () => {
      const { service, trips } = makeService();
      trips.updateWithVersion.mockResolvedValue(trip());

      await service.remove(trip(), 'owner', 'editor');

      const [, , update] = trips.updateWithVersion.mock.calls[0] as [
        string,
        number,
        { members: Array<{ userId: string }>; invitation: unknown },
      ];
      expect(update.members).toEqual([]);
      expect(update.invitation).toBeNull();
    });
  });

  describe('invitation links', () => {
    it('creates a 64-character token and stores only its hash', async () => {
      const { service, trips } = makeService();
      trips.updateWithVersion.mockResolvedValue(trip());

      const invitation = await service.createInvitation(trip(), 'owner');

      expect(invitation.token).toMatch(/^[a-f0-9]{64}$/);
      expect(invitation.expiresAt.getTime()).toBeGreaterThan(Date.now());
      const [, , update] = trips.updateWithVersion.mock.calls[0] as [
        string,
        number,
        { invitation: { tokenHash: string; expiresAt: Date } },
      ];
      expect(update.invitation.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(update.invitation.tokenHash).not.toBe(invitation.token);
      expect(update.invitation.expiresAt).toEqual(invitation.expiresAt);
    });

    it('rejects malformed tokens without touching the database', async () => {
      const { service } = makeService();

      await expectApiError(
        service.preview('not-a-token'),
        404,
        'INVITATION_UNAVAILABLE',
      );
    });
  });
});
