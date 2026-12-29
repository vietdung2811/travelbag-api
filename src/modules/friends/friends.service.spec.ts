import { ApiError } from '../../common/errors/api-error';
import { MediaService } from '../media/media.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UserDocument } from '../users/user.schema';
import { UsersRepository } from '../users/users.repository';
import { pairIdOf } from './friend-pair';
import { FriendshipDocument } from './friendship.schema';
import { FriendsRepository } from './friends.repository';
import { FriendsService } from './friends.service';

const ME = '665f1c2b9a1e4b0012345678';
const OTHER = '665f1c2b9a1e4b0099999999';

const user = (
  id: string,
  displayName: string | null = null,
  avatarPhotoId: string | null = null,
): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id.slice(-4)}@travelbag.app`,
    displayName,
    avatarPhotoId,
  }) as unknown as UserDocument;

const row = (overrides: Partial<FriendshipDocument> = {}): FriendshipDocument =>
  ({
    pairId: pairIdOf(ME, OTHER),
    fromId: ME,
    toId: OTHER,
    accepted: false,
    revision: 'rev-1',
    ...overrides,
  }) as unknown as FriendshipDocument;

const build = () => {
  const friendships = {
    get: jest.fn(),
    listForUser: jest.fn(),
    create: jest.fn(),
    accept: jest.fn(),
    remove: jest.fn(),
  } as unknown as FriendsRepository;
  const users = {
    findById: jest.fn(),
    findByNormalizedEmail: jest.fn(),
  } as unknown as UsersRepository;
  const media = { optional: jest.fn() } as unknown as MediaService;
  const notifications = {
    dispatch: jest.fn().mockResolvedValue(true),
  } as unknown as NotificationsService;

  return {
    service: new FriendsService(friendships, users, media, notifications),
    friendships: friendships as unknown as {
      get: jest.Mock;
      listForUser: jest.Mock;
      create: jest.Mock;
      accept: jest.Mock;
      remove: jest.Mock;
    },
    users: users as unknown as {
      findById: jest.Mock;
      findByNormalizedEmail: jest.Mock;
    },
    media: media as unknown as { optional: jest.Mock },
    notifications: notifications as unknown as { dispatch: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('FriendsService', () => {
  describe('search', () => {
    it('rejects an email without an at sign', async () => {
      const { service } = build();

      await expectApiError(
        service.search(ME, 'minh'),
        400,
        'FRIEND_EMAIL_REQUIRED',
      );
    });

    it('rejects an email shorter than three characters', async () => {
      const { service } = build();

      await expectApiError(
        service.search(ME, 'a@'),
        400,
        'FRIEND_EMAIL_REQUIRED',
      );
    });

    it('returns an empty list for your own account', async () => {
      const { service, users } = build();
      users.findByNormalizedEmail.mockResolvedValue(user(ME));

      await expect(service.search(ME, 'minh@travelbag.app')).resolves.toEqual(
        [],
      );
    });

    it('returns an empty list when no account matches', async () => {
      const { service, users } = build();
      users.findByNormalizedEmail.mockResolvedValue(null);

      await expect(service.search(ME, 'nobody@travelbag.app')).resolves.toEqual(
        [],
      );
      expect(users.findByNormalizedEmail).toHaveBeenCalledWith(
        'nobody@travelbag.app',
      );
    });

    it('normalizes the email and reports none when no relation exists', async () => {
      const { service, users, friendships } = build();
      users.findByNormalizedEmail.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get.mockResolvedValue(null);

      await expect(service.search(ME, ' Minh@TravelBag.App ')).resolves.toEqual(
        [
          {
            userId: OTHER,
            name: 'Minh',
            avatarUrl: null,
            status: 'none',
            revision: null,
          },
        ],
      );
      expect(users.findByNormalizedEmail).toHaveBeenCalledWith(
        'minh@travelbag.app',
      );
    });
  });

  describe('get', () => {
    it('rejects asking about yourself', async () => {
      const { service } = build();

      await expectApiError(service.get(ME, ME), 400, 'FRIEND_SELF');
    });

    it('returns 404 for an unparseable account id', async () => {
      const { service } = build();

      await expectApiError(service.get(ME, 'nope'), 404, 'PERSON_NOT_FOUND');
    });

    it('returns 404 when the account is gone', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(null);

      await expectApiError(service.get(ME, OTHER), 404, 'PERSON_NOT_FOUND');
    });

    it('reports outgoing for a request you sent', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get.mockResolvedValue(row());

      await expect(service.get(ME, OTHER)).resolves.toEqual({
        userId: OTHER,
        name: 'Minh',
        avatarUrl: null,
        status: 'outgoing',
        revision: 'rev-1',
      });
    });

    it('reports incoming for a request sent to you', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get.mockResolvedValue(row({ fromId: OTHER, toId: ME }));

      await expect(service.get(ME, OTHER)).resolves.toMatchObject({
        status: 'incoming',
      });
    });

    it('reports friends once accepted', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get.mockResolvedValue(row({ accepted: true }));

      await expect(service.get(ME, OTHER)).resolves.toMatchObject({
        status: 'friends',
      });
    });
  });

  describe('send', () => {
    it('creates a pending request from the caller', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get.mockResolvedValue(null);
      friendships.create.mockResolvedValue(row({ revision: 'rev-new' }));

      await expect(service.send(ME, OTHER)).resolves.toEqual({
        userId: OTHER,
        name: 'Minh',
        avatarUrl: null,
        status: 'outgoing',
        revision: 'rev-new',
      });
      expect(friendships.create).toHaveBeenCalledWith(
        expect.objectContaining({ fromId: ME, toId: OTHER, accepted: false }),
      );
    });

    it('returns the existing relation instead of duplicating it', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get.mockResolvedValue(row({ accepted: true }));

      await expect(service.send(ME, OTHER)).resolves.toMatchObject({
        status: 'friends',
      });
      expect(friendships.create).not.toHaveBeenCalled();
    });

    it('resolves a crossed request using the stored relation', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER, 'Minh'));
      friendships.get
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(row({ fromId: OTHER, toId: ME }));
      friendships.create.mockResolvedValue(null);

      await expect(service.send(ME, OTHER)).resolves.toMatchObject({
        status: 'incoming',
      });
    });
  });

  describe('accept', () => {
    it('returns 404 when the request disappeared', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER));
      friendships.get.mockResolvedValue(null);

      await expectApiError(
        service.accept(ME, OTHER, 'rev-1'),
        404,
        'FRIEND_REQUEST_NOT_FOUND',
      );
    });

    it('rejects a stale revision', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER));
      friendships.get.mockResolvedValue(row({ revision: 'rev-2' }));

      await expectApiError(
        service.accept(ME, OTHER, 'rev-1'),
        409,
        'FRIEND_CHANGED',
      );
    });

    it('rejects the sender accepting their own request', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER));
      friendships.get.mockResolvedValue(row());

      await expectApiError(
        service.accept(ME, OTHER, 'rev-1'),
        403,
        'FRIEND_RECIPIENT_REQUIRED',
      );
    });

    it('accepts atomically and returns friends', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER));
      friendships.get.mockResolvedValue(row({ fromId: OTHER, toId: ME }));
      friendships.accept.mockResolvedValue(
        row({ fromId: OTHER, toId: ME, accepted: true, revision: 'rev-2' }),
      );

      await expect(service.accept(ME, OTHER, 'rev-1')).resolves.toMatchObject({
        status: 'friends',
        revision: 'rev-2',
      });
    });

    it('is idempotent for an already accepted pair', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER));
      friendships.get.mockResolvedValue(row({ accepted: true }));

      await expect(service.accept(ME, OTHER, 'rev-1')).resolves.toMatchObject({
        status: 'friends',
      });
      expect(friendships.accept).not.toHaveBeenCalled();
    });

    it('returns 409 when the atomic accept loses a race', async () => {
      const { service, users, friendships } = build();
      users.findById.mockResolvedValue(user(OTHER));
      friendships.get.mockResolvedValue(row({ fromId: OTHER, toId: ME }));
      friendships.accept.mockResolvedValue(null);

      await expectApiError(
        service.accept(ME, OTHER, 'rev-1'),
        409,
        'FRIEND_CHANGED',
      );
    });
  });

  describe('remove', () => {
    it('rejects removing yourself', async () => {
      const { service } = build();

      await expectApiError(service.remove(ME, ME, 'rev-1'), 400, 'FRIEND_SELF');
    });

    it('returns 404 when there is no relation', async () => {
      const { service, friendships } = build();
      friendships.get.mockResolvedValue(null);

      await expectApiError(
        service.remove(ME, OTHER, 'rev-1'),
        404,
        'FRIEND_REQUEST_NOT_FOUND',
      );
    });

    it('rejects a stale revision', async () => {
      const { service, friendships } = build();
      friendships.get.mockResolvedValue(row({ revision: 'rev-2' }));

      await expectApiError(
        service.remove(ME, OTHER, 'rev-1'),
        409,
        'FRIEND_CHANGED',
      );
    });

    it('deletes a matching relation', async () => {
      const { service, friendships } = build();
      friendships.get.mockResolvedValue(row());
      friendships.remove.mockResolvedValue(true);

      await expect(service.remove(ME, OTHER, 'rev-1')).resolves.toBeUndefined();
      expect(friendships.remove).toHaveBeenCalledWith(
        pairIdOf(ME, OTHER),
        'rev-1',
      );
    });

    it('returns 409 when the atomic delete loses a race', async () => {
      const { service, friendships } = build();
      friendships.get.mockResolvedValue(row());
      friendships.remove.mockResolvedValue(false);

      await expectApiError(
        service.remove(ME, OTHER, 'rev-1'),
        409,
        'FRIEND_CHANGED',
      );
    });
  });

  describe('list', () => {
    it('groups relations and hides accounts that are gone', async () => {
      const { service, users, friendships } = build();
      const missing = '665f1c2b9a1e4b0077777777';
      friendships.listForUser.mockResolvedValue([
        row({ accepted: true }),
        row({
          pairId: pairIdOf(ME, '665f1c2b9a1e4b0055555555'),
          fromId: '665f1c2b9a1e4b0055555555',
          toId: ME,
          revision: 'rev-in',
        }),
        row({
          pairId: pairIdOf(ME, missing),
          toId: missing,
          revision: 'rev-gone',
        }),
      ]);
      users.findById.mockImplementation((id: string) =>
        Promise.resolve(id === missing ? null : user(id, id.slice(-4))),
      );

      const result = await service.list(ME);

      expect(result.friends).toHaveLength(1);
      expect(result.incoming).toEqual([
        expect.objectContaining({ status: 'incoming', revision: 'rev-in' }),
      ]);
      expect(result.outgoing).toEqual([]);
    });

    it('resolves thumbnail avatarUrl inline when a friend has an avatarPhotoId', async () => {
      const { service, users, friendships, media } = build();
      friendships.listForUser.mockResolvedValue([row({ accepted: true })]);
      users.findById.mockResolvedValue(user(OTHER, 'Minh', 'avatar-1.jpg'));
      media.optional.mockResolvedValue({
        id: 'avatar-1.jpg',
        url: 'https://cdn.example/original.jpg',
        thumbnailUrl: 'https://cdn.example/thumb.jpg',
      });

      const result = await service.list(ME);

      expect(media.optional).toHaveBeenCalledWith(OTHER, 'avatar-1.jpg');
      expect(result.friends).toEqual([
        {
          userId: OTHER,
          name: 'Minh',
          avatarUrl: 'https://cdn.example/thumb.jpg',
          status: 'friends',
          revision: 'rev-1',
        },
      ]);
    });
  });
});
