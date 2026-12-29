import { Injectable, Logger, Optional } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { isValidObjectId } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import {
  MarkAllReadResponseDto,
  MarkReadResponseDto,
  NotificationItemDto,
  NotificationsPageDto,
  UnreadCountDto,
} from './dto/notifications.dto';
import { NotificationDocument, NotificationKind } from './notification.schema';
import { NotificationsQueue } from './notifications.queue';
import { NotificationsRepository } from './notifications.repository';

export type DispatchNotificationInput = {
  recipientId: string;
  actorId: string;
  kind: NotificationKind;
  tripId?: string | null;
  postId?: string | null;
  title?: string | null;
  dedupeKey: string;
};

const PAGE_SIZE = 20;
const UNAVAILABLE_MESSAGE = 'This activity is no longer available';

const stableEventId = (input: DispatchNotificationInput): string =>
  createHash('sha256')
    .update(
      JSON.stringify([
        input.recipientId,
        input.actorId,
        input.kind,
        input.tripId ?? null,
        input.postId ?? null,
        input.dedupeKey,
      ]),
    )
    .digest('hex');

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly repository: NotificationsRepository,
    private readonly users: UsersRepository,
    @Optional() private readonly queue?: NotificationsQueue,
    @Optional() private readonly realtime?: RealtimeEventsService,
  ) {}

  async dispatch(input: DispatchNotificationInput): Promise<boolean> {
    if (input.recipientId === input.actorId) {
      return false;
    }

    if (this.queue?.enabled) {
      try {
        await this.queue.publish(input);
        return true;
      } catch (error) {
        this.logger.warn(
          `Falling back to inline notification write: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return this.persist(input);
  }

  async persist(input: DispatchNotificationInput): Promise<boolean> {
    if (input.recipientId === input.actorId) {
      return false;
    }

    const inserted = await this.repository.insertOnce({
      eventId: stableEventId(input),
      recipientId: input.recipientId,
      actorId: input.actorId,
      kind: input.kind,
      tripId: input.tripId ?? null,
      postId: input.postId ?? null,
      title: input.title ?? null,
      order: Date.now(),
    });

    if (inserted && this.realtime) {
      const actor = isValidObjectId(input.actorId)
        ? await this.users.findById(input.actorId)
        : null;
      const actorName = displayNameOf(actor);
      await this.realtime.emitUserEvent(input.recipientId, 'notification:new', {
        kind: input.kind,
        tripId: input.tripId ?? null,
        postId: input.postId ?? null,
        title: input.title ?? null,
        actorName,
        message: this.formatMessage(input.kind, actorName, input.title ?? null),
      });
    }

    return inserted;
  }

  async retract(inputs: DispatchNotificationInput[]): Promise<number> {
    const targets = inputs.filter(
      (input) => input.recipientId !== input.actorId,
    );
    if (targets.length === 0) {
      return 0;
    }

    const eventIds = targets.map((input) => stableEventId(input));
    const deletedCount = await this.repository.deleteByEventIds(eventIds);

    if (this.realtime) {
      const notifiedRecipients = new Set<string>();
      for (const input of targets) {
        if (notifiedRecipients.has(input.recipientId)) {
          continue;
        }
        notifiedRecipients.add(input.recipientId);
        await this.realtime.emitUserEvent(
          input.recipientId,
          'notification:retracted',
          {
            kind: input.kind,
            tripId: input.tripId ?? null,
            postId: input.postId ?? null,
          },
        );
      }
    }

    return deletedCount;
  }

  async list(
    recipientId: string,
    cursorId?: string,
  ): Promise<NotificationsPageDto> {
    let cursor: { order: number; id: NotificationDocument['_id'] } | undefined;

    if (cursorId !== undefined && cursorId.trim().length > 0) {
      const trimmed = cursorId.trim();
      if (!isValidObjectId(trimmed)) {
        throw new ApiError(
          400,
          'INVALID_CURSOR',
          'The notification cursor is invalid.',
        );
      }
      const anchor = await this.repository.findOwned(trimmed, recipientId);
      if (!anchor) {
        const unreadCount = await this.repository.countUnread(recipientId);
        return { items: [], nextCursor: null, unreadCount };
      }
      cursor = { order: anchor.order, id: anchor._id };
    }

    const [rows, unreadCount] = await Promise.all([
      this.repository.findPage(recipientId, PAGE_SIZE + 1, cursor),
      this.repository.countUnread(recipientId),
    ]);

    const hasMore = rows.length > PAGE_SIZE;
    const pageRows = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
    const nextCursor = hasMore
      ? pageRows[pageRows.length - 1]._id.toString()
      : null;

    const actorNames = new Map<string, string>();
    for (const actorId of new Set(pageRows.map((row) => row.actorId))) {
      const actor = isValidObjectId(actorId)
        ? await this.users.findById(actorId)
        : null;
      actorNames.set(actorId, displayNameOf(actor));
    }

    const items: NotificationItemDto[] = [];
    for (const row of pageRows) {
      items.push(
        await this.resolveItem(
          recipientId,
          row,
          actorNames.get(row.actorId) ?? 'Traveler',
        ),
      );
    }

    return { items, nextCursor, unreadCount };
  }

  async unreadCount(recipientId: string): Promise<UnreadCountDto> {
    return { unreadCount: await this.repository.countUnread(recipientId) };
  }

  async markRead(
    recipientId: string,
    id: string,
  ): Promise<MarkReadResponseDto> {
    const updated = await this.repository.markRead(id, recipientId);
    if (!updated) {
      throw new ApiError(
        404,
        'NOTIFICATION_NOT_FOUND',
        'The notification was not found.',
      );
    }
    return { id, isRead: true };
  }

  async markAllRead(recipientId: string): Promise<MarkAllReadResponseDto> {
    const updatedCount = await this.repository.markAllRead(recipientId);
    return { updatedCount, unreadCount: 0 };
  }

  private async resolveItem(
    recipientId: string,
    row: NotificationDocument,
    actorName: string,
  ): Promise<NotificationItemDto> {
    const available = await this.isAvailable(recipientId, row);
    const createdAt = row.createdAt ?? new Date(row.order);

    if (!available) {
      return {
        id: row._id.toString(),
        kind: row.kind,
        actorName: null,
        title: null,
        createdAt,
        isRead: row.readAt !== null,
        postId: null,
        tripId: null,
        available: false,
        message: UNAVAILABLE_MESSAGE,
      };
    }

    return {
      id: row._id.toString(),
      kind: row.kind,
      actorName,
      title: row.title,
      createdAt,
      isRead: row.readAt !== null,
      postId: row.postId,
      tripId: row.tripId,
      available: true,
      message: this.formatMessage(row.kind, actorName, row.title),
    };
  }

  private async isAvailable(
    recipientId: string,
    row: NotificationDocument,
  ): Promise<boolean> {
    if (row.kind === NotificationKind.TripInvitation) {
      if (!row.tripId) {
        return false;
      }
      const trip = await this.repository.findTripById(row.tripId);
      return trip !== null;
    }

    if (
      row.kind === NotificationKind.MemoryReaction ||
      row.kind === NotificationKind.FriendCheckin ||
      row.kind === NotificationKind.ChecklistAssigned ||
      row.kind === NotificationKind.ItineraryDayFinalized ||
      row.kind === NotificationKind.TripExpenseAdded ||
      row.kind === NotificationKind.TripPhotoAdded ||
      row.kind === NotificationKind.ChangeRequestCreated ||
      row.kind === NotificationKind.ChangeRequestApproved ||
      row.kind === NotificationKind.ChangeRequestRejected
    ) {
      if (!row.tripId) {
        return false;
      }
      const trip = await this.repository.findTripById(row.tripId);
      if (!trip) {
        return false;
      }
      const isMember =
        trip.ownerId === recipientId ||
        trip.members.some((member) => member.userId === recipientId);
      if (!isMember) {
        return false;
      }
      if (row.kind === NotificationKind.FriendCheckin) {
        return this.repository.isAcceptedFriend(recipientId, row.actorId);
      }
      return true;
    }

    if (
      row.kind === NotificationKind.PostLike ||
      row.kind === NotificationKind.PostComment ||
      row.kind === NotificationKind.PostSave
    ) {
      if (!row.postId) {
        return false;
      }
      return this.repository.isPostPublished(row.postId);
    }

    return true;
  }

  private formatMessage(
    kind: NotificationKind,
    actorName: string,
    title: string | null,
  ): string {
    const suffix = title ? ` "${title}"` : '';
    switch (kind) {
      case NotificationKind.FriendRequest:
        return `${actorName} sent you a friend request`;
      case NotificationKind.FriendAccepted:
        return `${actorName} accepted your friend request`;
      case NotificationKind.TripInvitation:
        return `${actorName} invited you to${suffix || ' a trip'}`;
      case NotificationKind.MemoryReaction:
        return `${actorName} reacted to your memory in${suffix || ' a trip'}`;
      case NotificationKind.FriendCheckin:
        return `${actorName} checked in during${suffix || ' a trip'}`;
      case NotificationKind.PostLike:
        return `${actorName} liked your post${suffix}`;
      case NotificationKind.PostComment:
        return `${actorName} commented on your post${suffix}`;
      case NotificationKind.PostSave:
        return `${actorName} saved your itinerary${suffix}`;
      case NotificationKind.ItineraryCopy:
        return `${actorName} used your itinerary${suffix}`;
      case NotificationKind.ChecklistAssigned:
        return `${actorName} assigned you a checklist item${suffix}`;
      case NotificationKind.ItineraryDayFinalized:
        return `${actorName} finalized the itinerary${suffix}`;
      case NotificationKind.TripExpenseAdded:
        return `${actorName} added a new expense${suffix}`;
      case NotificationKind.TripPhotoAdded:
        return `${actorName} uploaded new photos to${suffix || ' a trip'}`;
      case NotificationKind.ChangeRequestCreated:
        return `${actorName} proposed an itinerary change in${suffix || ' a trip'}`;
      case NotificationKind.ChangeRequestApproved:
        return `${actorName} approved your itinerary proposal in${suffix || ' a trip'}`;
      case NotificationKind.ChangeRequestRejected:
        return `${actorName} rejected your itinerary proposal in${suffix || ' a trip'}`;
    }
  }
}
