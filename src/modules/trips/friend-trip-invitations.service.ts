import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { isValidObjectId } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { pairIdOf } from '../friends/friend-pair';
import { FriendsRepository } from '../friends/friends.repository';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { UserDocument } from '../users/user.schema';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { FriendTripInvitationResponseDto } from './dto/friend-trip-invitation-response.dto';
import { FriendTripInvitationsRepository } from './friend-trip-invitations.repository';
import { Trip, TripMember } from './trip.schema';
import { TripsRepository } from './trips.repository';

const INVITATION_DAYS = 7;
const MAX_MEMBERS = 99;

const newRound = (): string => randomUUID().replace(/-/g, '');

const invitationId = (
  tripId: string,
  senderId: string,
  recipientId: string,
): string =>
  createHash('sha256')
    .update(JSON.stringify([tripId, senderId, recipientId]))
    .digest('hex');

@Injectable()
export class FriendTripInvitationsService {
  constructor(
    private readonly trips: TripsRepository,
    private readonly friendships: FriendsRepository,
    private readonly users: UsersRepository,
    private readonly invitations: FriendTripInvitationsRepository,
    private readonly notifications: NotificationsService,
  ) {}

  async send(trip: Trip, senderId: string, recipientId: string): Promise<void> {
    if (trip.ownerId !== senderId) {
      throw new ApiError(
        403,
        'TRIP_OWNER_REQUIRED',
        'Only the owner can invite friends.',
      );
    }

    const friendship = await this.friendships.get(
      pairIdOf(senderId, recipientId),
    );
    if (!friendship?.accepted) {
      throw new ApiError(
        403,
        'FRIEND_REQUIRED',
        'Choose someone from your friends list.',
      );
    }

    if (
      trip.ownerId === recipientId ||
      trip.members.some((member) => member.userId === recipientId)
    ) {
      return;
    }

    const id = invitationId(trip.id, senderId, recipientId);
    const existing = await this.invitations.get(id, recipientId);
    const pending =
      existing !== null &&
      !existing.accepted &&
      existing.expiresAt.getTime() > Date.now();

    const round = pending ? existing.round : newRound();

    await this.invitations.save({
      id,
      tripId: trip.id,
      senderId,
      recipientId,
      expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
      accepted: false,
      round,
    });

    await this.notifications.dispatch({
      recipientId,
      actorId: senderId,
      kind: NotificationKind.TripInvitation,
      tripId: trip.id,
      title: trip.name,
      dedupeKey: round,
    });
  }

  async list(recipientId: string): Promise<FriendTripInvitationResponseDto[]> {
    const rows = await this.invitations.list(recipientId);
    const result: FriendTripInvitationResponseDto[] = [];

    for (const row of rows) {
      if (row.accepted || row.expiresAt.getTime() <= Date.now()) {
        continue;
      }

      const trip = await this.trips.findById(row.tripId);
      if (
        !trip ||
        trip.ownerId !== row.senderId ||
        trip.members.some((member) => member.userId === recipientId)
      ) {
        continue;
      }

      result.push({
        id: row.id,
        tripId: trip.id,
        tripName: trip.name,
        organizer: displayNameOf(await this.findUser(row.senderId)),
        startDate: trip.startDate,
        numberOfDays: trip.numberOfDays,
        expiresAt: row.expiresAt,
      });
    }

    return result;
  }

  async accept(recipientId: string, id: string): Promise<{ tripId: string }> {
    const invitation = await this.invitations.get(id, recipientId);
    if (!invitation || invitation.expiresAt.getTime() <= Date.now()) {
      throw this.unavailable();
    }

    const trip = await this.trips.findById(invitation.tripId);
    if (!trip || trip.ownerId !== invitation.senderId) {
      throw this.unavailable();
    }

    if (
      trip.ownerId === recipientId ||
      trip.members.some((member) => member.userId === recipientId)
    ) {
      return { tripId: trip.id };
    }

    if (invitation.accepted) {
      throw this.unavailable();
    }

    if (trip.members.length >= MAX_MEMBERS) {
      throw new ApiError(
        409,
        'TRIP_FULL',
        'This trip has reached its 100-person limit.',
      );
    }

    const members: TripMember[] = [
      ...this.plainMembers(trip),
      { userId: recipientId, role: TripRole.Member, joinedAt: new Date() },
    ];
    const updated = await this.trips.updateWithVersion(trip.id, trip.version, {
      members,
    });
    if (!updated) {
      throw new ApiError(
        409,
        'TRIP_VERSION_CONFLICT',
        'The trip changed. Please accept the invitation again.',
      );
    }

    await this.invitations.markAccepted(id, recipientId);
    return { tripId: trip.id };
  }

  async decline(recipientId: string, id: string): Promise<void> {
    await this.invitations.delete(id, recipientId);
  }

  private async findUser(id: string): Promise<UserDocument | null> {
    return isValidObjectId(id) ? this.users.findById(id) : null;
  }

  private plainMembers(trip: Trip): TripMember[] {
    return trip.members.map((member) => ({
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
    }));
  }

  private unavailable(): ApiError {
    return new ApiError(
      404,
      'INVITATION_UNAVAILABLE',
      'This invitation is unavailable or expired.',
    );
  }
}
