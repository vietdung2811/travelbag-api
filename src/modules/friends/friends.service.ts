import { Injectable } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { MediaService } from '../media/media.service';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { UserDocument } from '../users/user.schema';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { newRevision, pairIdOf } from './friend-pair';
import { FriendshipDocument } from './friendship.schema';
import { FriendsRepository } from './friends.repository';

export type FriendStatus = 'none' | 'incoming' | 'outgoing' | 'friends';

export type FriendPerson = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  status: FriendStatus;
  revision: string | null;
};

@Injectable()
export class FriendsService {
  constructor(
    private readonly friendships: FriendsRepository,
    private readonly users: UsersRepository,
    private readonly media: MediaService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(userId: string) {
    const rows = await this.friendships.listForUser(userId);
    const resolved = await Promise.all(
      rows.map(async (row) => {
        const otherId = row.fromId === userId ? row.toId : row.fromId;
        const other = isValidObjectId(otherId)
          ? await this.users.findById(otherId)
          : null;
        return other ? this.person(userId, other, row) : null;
      }),
    );
    const people = resolved.filter(
      (person): person is FriendPerson => person !== null,
    );

    return {
      friends: people.filter((person) => person.status === 'friends'),
      incoming: people.filter((person) => person.status === 'incoming'),
      outgoing: people.filter((person) => person.status === 'outgoing'),
    };
  }

  async search(userId: string, email: string | undefined) {
    const query = email?.trim() ?? '';
    if (query.length < 3 || query.length > 254 || !query.includes('@')) {
      throw new ApiError(
        400,
        'FRIEND_EMAIL_REQUIRED',
        "Enter your friend's complete account email.",
      );
    }

    const other = await this.users.findByNormalizedEmail(query.toLowerCase());
    if (!other || other._id.toString() === userId) {
      return [];
    }

    const otherId = other._id.toString();
    return [
      await this.person(
        userId,
        other,
        await this.friendships.get(pairIdOf(userId, otherId)),
      ),
    ];
  }

  async get(userId: string, otherId: string): Promise<FriendPerson> {
    const other = await this.requiredOther(userId, otherId);
    return this.person(
      userId,
      other,
      await this.friendships.get(pairIdOf(userId, otherId)),
    );
  }

  async send(userId: string, otherId: string): Promise<FriendPerson> {
    const other = await this.requiredOther(userId, otherId);
    const pairId = pairIdOf(userId, otherId);
    const existing = await this.friendships.get(pairId);
    if (existing) {
      return this.person(userId, other, existing);
    }

    const created = await this.friendships.create({
      pairId,
      fromId: userId,
      toId: otherId,
      accepted: false,
      revision: newRevision(),
    });

    if (created) {
      await this.notifications.dispatch({
        recipientId: otherId,
        actorId: userId,
        kind: NotificationKind.FriendRequest,
        dedupeKey: created.revision,
      });
      return this.person(userId, other, created);
    }

    const raced = await this.friendships.get(pairId);
    if (!raced) {
      throw this.conflict();
    }
    return this.person(userId, other, raced);
  }

  async accept(
    userId: string,
    otherId: string,
    revision: string,
  ): Promise<FriendPerson> {
    const other = await this.requiredOther(userId, otherId);
    const document = await this.friendships.get(pairIdOf(userId, otherId));
    if (!document) {
      throw this.requestNotFound();
    }
    if (document.revision !== revision) {
      throw this.conflict();
    }
    if (document.accepted) {
      return this.person(userId, other, document);
    }
    if (document.toId !== userId) {
      throw new ApiError(
        403,
        'FRIEND_RECIPIENT_REQUIRED',
        'Only the recipient can accept a friend request.',
      );
    }

    const updated = await this.friendships.accept(
      document.pairId,
      revision,
      newRevision(),
    );
    if (!updated) {
      throw this.conflict();
    }
    await this.notifications.dispatch({
      recipientId: document.fromId,
      actorId: userId,
      kind: NotificationKind.FriendAccepted,
      dedupeKey: updated.revision,
    });
    return this.person(userId, other, updated);
  }

  async remove(
    userId: string,
    otherId: string,
    revision: string,
  ): Promise<void> {
    if (userId === otherId) {
      throw this.self();
    }

    const pairId = pairIdOf(userId, otherId);
    const document = await this.friendships.get(pairId);
    if (!document) {
      throw this.requestNotFound();
    }
    if (document.revision !== revision) {
      throw this.conflict();
    }
    if (!(await this.friendships.remove(pairId, revision))) {
      throw this.conflict();
    }
  }

  async avatar(otherId: string) {
    if (!isValidObjectId(otherId)) {
      throw this.personNotFound();
    }
    const other = await this.users.findById(otherId);
    if (!other) {
      throw this.personNotFound();
    }
    if (!other.avatarPhotoId) {
      return { avatarUrl: null, expiresAt: null };
    }
    const photo = await this.media.optional(otherId, other.avatarPhotoId);
    return {
      avatarUrl: photo ? (photo.thumbnailUrl ?? photo.url) : null,
      expiresAt: photo?.expiresAt ?? null,
    };
  }

  private async requiredOther(
    userId: string,
    otherId: string,
  ): Promise<UserDocument> {
    if (userId === otherId) {
      throw this.self();
    }
    const other = isValidObjectId(otherId)
      ? await this.users.findById(otherId)
      : null;
    if (!other) {
      throw this.personNotFound();
    }
    return other;
  }

  private async person(
    userId: string,
    other: UserDocument,
    document: FriendshipDocument | null,
  ): Promise<FriendPerson> {
    const otherId = other._id.toString();
    return {
      userId: otherId,
      name: displayNameOf(other),
      avatarUrl: await this.resolveAvatarUrl(otherId, other.avatarPhotoId),
      status: !document
        ? 'none'
        : document.accepted
          ? 'friends'
          : document.fromId === userId
            ? 'outgoing'
            : 'incoming',
      revision: document?.revision ?? null,
    };
  }

  private async resolveAvatarUrl(
    userId: string,
    avatarPhotoId?: string | null,
  ): Promise<string | null> {
    if (!avatarPhotoId) {
      return null;
    }
    const photo = await this.media.optional(userId, avatarPhotoId);
    return photo ? (photo.thumbnailUrl ?? photo.url) : null;
  }

  private requestNotFound(): ApiError {
    return new ApiError(
      404,
      'FRIEND_REQUEST_NOT_FOUND',
      'This connection no longer exists. Refresh your friends list.',
    );
  }

  private personNotFound(): ApiError {
    return new ApiError(
      404,
      'PERSON_NOT_FOUND',
      'This account is no longer available.',
    );
  }

  private conflict(): ApiError {
    return new ApiError(
      409,
      'FRIEND_CHANGED',
      'This connection changed. Refresh and try again.',
    );
  }

  private self(): ApiError {
    return new ApiError(
      400,
      'FRIEND_SELF',
      'You cannot send yourself a friend request.',
    );
  }
}
