import { Types } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { TripDocument } from '../trips/trip.schema';
import { UserDocument } from '../users/user.schema';
import { UsersRepository } from '../users/users.repository';
import { NotificationDocument, NotificationKind } from './notification.schema';
import {
  NewNotification,
  NotificationsRepository,
} from './notifications.repository';
import { NotificationsService } from './notifications.service';

const RECIPIENT = '665f1c2b9a1e4b0000000001';
const ACTOR = '665f1c2b9a1e4b0000000002';
const NOTIF_ID = '665f1c2b9a1e4b00000000aa';

const notificationRow = (
  overrides: Partial<NotificationDocument> = {},
): NotificationDocument =>
  ({
    _id: new Types.ObjectId(NOTIF_ID),
    eventId: 'evt-1',
    recipientId: RECIPIENT,
    actorId: ACTOR,
    kind: NotificationKind.FriendRequest,
    tripId: null,
    postId: null,
    title: null,
    order: 1_700_000_000_000,
    readAt: null,
    createdAt: new Date('2026-12-15T01:00:00.000Z'),
    ...overrides,
  }) as unknown as NotificationDocument;

const userRow = (id: string, displayName: string): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id}@travelbag.app`,
    displayName,
  }) as unknown as UserDocument;

const tripRow = (ownerId: string, memberIds: string[] = []): TripDocument =>
  ({
    id: 'trip-1',
    ownerId,
    members: memberIds.map((userId) => ({
      userId,
      role: TripRole.Member,
      joinedAt: new Date(),
    })),
  }) as unknown as TripDocument;

const build = () => {
  const repository = {
    insertOnce: jest.fn(),
    findPage: jest.fn(),
    findOwned: jest.fn(),
    countUnread: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
    deleteByEventIds: jest.fn(),
    findTripById: jest.fn(),
    isAcceptedFriend: jest.fn(),
    isPostPublished: jest.fn(),
  } as unknown as NotificationsRepository;

  const users = {
    findById: jest.fn(),
  } as unknown as UsersRepository;

  return {
    service: new NotificationsService(repository, users),
    repository: repository as unknown as {
      insertOnce: jest.Mock<Promise<boolean>, [NewNotification]>;
      findPage: jest.Mock;
      findOwned: jest.Mock;
      countUnread: jest.Mock;
      markRead: jest.Mock;
      markAllRead: jest.Mock;
      deleteByEventIds: jest.Mock;
      findTripById: jest.Mock;
      isAcceptedFriend: jest.Mock;
      isPostPublished: jest.Mock;
    },
    users: users as unknown as { findById: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('NotificationsService', () => {
  describe('dispatch', () => {
    it('skips self-notifications', async () => {
      const { service, repository } = build();

      await expect(
        service.dispatch({
          recipientId: RECIPIENT,
          actorId: RECIPIENT,
          kind: NotificationKind.FriendRequest,
          dedupeKey: 'rev-1',
        }),
      ).resolves.toBe(false);
      expect(repository.insertOnce).not.toHaveBeenCalled();
    });

    it('creates a deterministic SHA-256 eventId for idempotent retries', async () => {
      const { service, repository } = build();
      repository.insertOnce.mockResolvedValue(true);

      await service.dispatch({
        recipientId: RECIPIENT,
        actorId: ACTOR,
        kind: NotificationKind.TripInvitation,
        tripId: 'trip-1',
        title: 'Đà Lạt',
        dedupeKey: 'round-1',
      });
      await service.dispatch({
        recipientId: RECIPIENT,
        actorId: ACTOR,
        kind: NotificationKind.TripInvitation,
        tripId: 'trip-1',
        title: 'Đà Lạt',
        dedupeKey: 'round-1',
      });

      const first = repository.insertOnce.mock.calls[0][0];
      const second = repository.insertOnce.mock.calls[1][0];
      expect(first.eventId).toMatch(/^[a-f0-9]{64}$/);
      expect(first.eventId).toBe(second.eventId);
    });
  });

  describe('list and cursor pagination', () => {
    it('rejects a malformed cursor with 400 INVALID_CURSOR', async () => {
      const { service } = build();

      await expectApiError(
        service.list(RECIPIENT, 'not-an-object-id'),
        400,
        'INVALID_CURSOR',
      );
    });

    it('returns empty items when the cursor is not owned by the recipient', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(null);
      repository.countUnread.mockResolvedValue(3);

      const page = await service.list(RECIPIENT, NOTIF_ID);

      expect(page).toEqual({ items: [], nextCursor: null, unreadCount: 3 });
      expect(repository.findPage).not.toHaveBeenCalled();
    });

    it('returns at most 20 items with nextCursor and unreadCount', async () => {
      const { service, repository, users } = build();
      const rows = Array.from({ length: 21 }, (_, index) =>
        notificationRow({
          _id: new Types.ObjectId(),
          order: 1_700_000_000_000 - index,
        }),
      );
      repository.findPage.mockResolvedValue(rows);
      repository.countUnread.mockResolvedValue(5);
      users.findById.mockResolvedValue(userRow(ACTOR, 'Minh'));

      const page = await service.list(RECIPIENT);

      expect(page.items).toHaveLength(20);
      expect(page.nextCursor).toBe(rows[19]._id.toString());
      expect(page.unreadCount).toBe(5);
      expect(page.items[0]).toMatchObject({
        kind: NotificationKind.FriendRequest,
        actorName: 'Minh',
        available: true,
        isRead: false,
        message: 'Minh sent you a friend request',
      });
    });

    it('passes the anchor order and id when loading the next page', async () => {
      const { service, repository } = build();
      const anchor = notificationRow({ order: 1_699_000_000_000 });
      repository.findOwned.mockResolvedValue(anchor);
      repository.findPage.mockResolvedValue([]);
      repository.countUnread.mockResolvedValue(0);

      const page = await service.list(RECIPIENT, NOTIF_ID);

      expect(repository.findPage).toHaveBeenCalledWith(RECIPIENT, 21, {
        order: 1_699_000_000_000,
        id: anchor._id,
      });
      expect(page.nextCursor).toBeNull();
    });
  });

  describe('privacy and availability masking', () => {
    it('masks a memory reaction after the recipient loses trip membership', async () => {
      const { service, repository, users } = build();
      repository.findPage.mockResolvedValue([
        notificationRow({
          kind: NotificationKind.MemoryReaction,
          tripId: 'trip-1',
          title: 'Private Trip',
        }),
      ]);
      repository.countUnread.mockResolvedValue(1);
      repository.findTripById.mockResolvedValue(tripRow(ACTOR, []));
      users.findById.mockResolvedValue(userRow(ACTOR, 'Minh'));

      const page = await service.list(RECIPIENT);

      expect(page.items[0]).toMatchObject({
        available: false,
        actorName: null,
        title: null,
        tripId: null,
        postId: null,
        message: 'This activity is no longer available',
      });
    });

    it('masks a friend check-in after the users unfriend', async () => {
      const { service, repository, users } = build();
      repository.findPage.mockResolvedValue([
        notificationRow({
          kind: NotificationKind.FriendCheckin,
          tripId: 'trip-1',
          title: 'Shared Trip',
        }),
      ]);
      repository.countUnread.mockResolvedValue(1);
      repository.findTripById.mockResolvedValue(tripRow(ACTOR, [RECIPIENT]));
      repository.isAcceptedFriend.mockResolvedValue(false);
      users.findById.mockResolvedValue(userRow(ACTOR, 'Minh'));

      const page = await service.list(RECIPIENT);

      expect(page.items[0].available).toBe(false);
      expect(page.items[0].tripId).toBeNull();
    });

    it('shows a trip invitation when the trip still exists', async () => {
      const { service, repository, users } = build();
      repository.findPage.mockResolvedValue([
        notificationRow({
          kind: NotificationKind.TripInvitation,
          tripId: 'trip-1',
          title: 'Đà Lạt',
        }),
      ]);
      repository.countUnread.mockResolvedValue(1);
      repository.findTripById.mockResolvedValue(tripRow(ACTOR, []));
      users.findById.mockResolvedValue(userRow(ACTOR, 'Minh'));

      const page = await service.list(RECIPIENT);

      expect(page.items[0]).toMatchObject({
        available: true,
        actorName: 'Minh',
        tripId: 'trip-1',
        title: 'Đà Lạt',
        message: 'Minh invited you to "Đà Lạt"',
      });
    });

    it('masks a social post notification when the post is unpublished', async () => {
      const { service, repository, users } = build();
      repository.findPage.mockResolvedValue([
        notificationRow({
          kind: NotificationKind.PostLike,
          postId: 'post_removed_1',
          title: 'Đà Lạt',
        }),
      ]);
      repository.countUnread.mockResolvedValue(1);
      repository.isPostPublished.mockResolvedValue(false);
      users.findById.mockResolvedValue(userRow(ACTOR, 'Minh'));

      const page = await service.list(RECIPIENT);

      expect(page.items[0].available).toBe(false);
      expect(page.items[0].postId).toBeNull();
    });
  });

  describe('unreadCount, markRead and markAllRead', () => {
    it('returns the unread count for the authenticated user', async () => {
      const { service, repository } = build();
      repository.countUnread.mockResolvedValue(4);

      await expect(service.unreadCount(RECIPIENT)).resolves.toEqual({
        unreadCount: 4,
      });
    });

    it('returns 404 when marking a notification owned by someone else', async () => {
      const { service, repository } = build();
      repository.markRead.mockResolvedValue(false);

      await expectApiError(
        service.markRead(RECIPIENT, NOTIF_ID),
        404,
        'NOTIFICATION_NOT_FOUND',
      );
    });

    it('marks an owned notification as read', async () => {
      const { service, repository } = build();
      repository.markRead.mockResolvedValue(true);

      await expect(service.markRead(RECIPIENT, NOTIF_ID)).resolves.toEqual({
        id: NOTIF_ID,
        isRead: true,
      });
    });

    it('marks all notifications read for the recipient', async () => {
      const { service, repository } = build();
      repository.markAllRead.mockResolvedValue(6);

      await expect(service.markAllRead(RECIPIENT)).resolves.toEqual({
        updatedCount: 6,
        unreadCount: 0,
      });
    });

    it('emits realtime notification:new when a new notification is persisted and supports new trip kinds', async () => {
      const { repository, users } = build();
      const emitUserEvent = jest.fn().mockResolvedValue(undefined);
      const realtime = {
        emitUserEvent,
      } as unknown as RealtimeEventsService;
      const service = new NotificationsService(
        repository as unknown as NotificationsRepository,
        users as unknown as UsersRepository,
        undefined,
        realtime,
      );

      repository.insertOnce.mockResolvedValue(true);
      users.findById.mockResolvedValue(userRow(ACTOR, 'Dũng'));

      await service.persist({
        recipientId: RECIPIENT,
        actorId: ACTOR,
        kind: NotificationKind.ItineraryDayFinalized,
        tripId: 'trip-1',
        title: 'Đà Lạt — Ngày 1',
        dedupeKey: 'day-finalize:day-1:v2',
      });

      expect(emitUserEvent).toHaveBeenCalledWith(
        RECIPIENT,
        'notification:new',
        expect.objectContaining({
          kind: NotificationKind.ItineraryDayFinalized,
          tripId: 'trip-1',
          actorName: 'Dũng',
          title: 'Đà Lạt — Ngày 1',
        }),
      );
    });

    it('retracts notifications by deterministic eventId and emits notification:retracted', async () => {
      const { repository, users } = build();
      const emitUserEvent = jest.fn().mockResolvedValue(undefined);
      const realtime = {
        emitUserEvent,
      } as unknown as RealtimeEventsService;
      const service = new NotificationsService(
        repository as unknown as NotificationsRepository,
        users as unknown as UsersRepository,
        undefined,
        realtime,
      );

      repository.insertOnce.mockResolvedValue(true);
      repository.deleteByEventIds.mockResolvedValue(1);

      const input = {
        recipientId: RECIPIENT,
        actorId: ACTOR,
        kind: NotificationKind.ChangeRequestCreated,
        tripId: 'trip-1',
        dedupeKey: 'proposal-created:cr_1234',
      };

      await service.persist(input);
      const persistedEventId = repository.insertOnce.mock.calls[0][0].eventId;

      const deleted = await service.retract([
        input,
        { ...input, recipientId: ACTOR },
      ]);

      expect(deleted).toBe(1);
      expect(repository.deleteByEventIds).toHaveBeenCalledWith([
        persistedEventId,
      ]);
      expect(emitUserEvent).toHaveBeenCalledWith(
        RECIPIENT,
        'notification:retracted',
        {
          kind: NotificationKind.ChangeRequestCreated,
          tripId: 'trip-1',
          postId: null,
        },
      );
    });
  });
});
