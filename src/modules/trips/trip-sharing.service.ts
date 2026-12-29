import { Injectable, Optional } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { MediaService } from '../media/media.service';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { UsersRepository } from '../users/users.repository';
import { ChangeMemberRoleDto } from './dto/change-member-role.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { Trip, TripMember } from './trip.schema';
import { TripsRepository } from './trips.repository';

const INVITATION_PATTERN = /^[a-f0-9]{64}$/;
const INVITATION_DAYS = 7;
const MAX_MEMBERS = 99;

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class TripSharingService {
  constructor(
    private readonly trips: TripsRepository,
    private readonly users: UsersRepository,
    @Optional() private readonly realtime?: RealtimeEventsService,
    @Optional() private readonly media?: MediaService,
  ) {}

  async members(trip: Trip, userId: string) {
    const owner = await this.users.findById(trip.ownerId);
    const [ownerAvatarUrl, restMembers] = await Promise.all([
      this.resolveAvatarUrl(trip.ownerId, owner?.avatarPhotoId),
      Promise.all(
        trip.members.map(async (member) => {
          const user = await this.users.findById(member.userId);
          return {
            userId: member.userId,
            name: this.displayName(user),
            avatarUrl: await this.resolveAvatarUrl(
              member.userId,
              user?.avatarPhotoId,
            ),
            role: member.role,
            isYou: member.userId === userId,
          };
        }),
      ),
    ]);

    const members = [
      {
        userId: trip.ownerId,
        name: this.displayName(owner),
        avatarUrl: ownerAvatarUrl,
        role: TripRole.Owner,
        isYou: trip.ownerId === userId,
      },
      ...restMembers,
    ];

    const invitationExpiresAt =
      trip.ownerId === userId &&
      trip.invitation &&
      new Date(trip.invitation.expiresAt).getTime() > Date.now()
        ? trip.invitation.expiresAt
        : null;

    return { members, invitationExpiresAt };
  }

  async inviteByEmail(trip: Trip, actorId: string, input: InviteMemberDto) {
    this.requireOwner(trip, actorId);

    const user = await this.users.findByNormalizedEmail(
      input.email.trim().toLowerCase(),
    );
    if (!user) {
      throw new ApiError(
        404,
        'USER_NOT_FOUND',
        'No TravelBag account uses this email.',
      );
    }

    const userId = user._id.toString();
    if (
      userId === trip.ownerId ||
      trip.members.some((member) => member.userId === userId)
    ) {
      throw new ApiError(
        409,
        'MEMBER_ALREADY_EXISTS',
        'This traveler is already on the trip.',
      );
    }

    if (trip.members.length >= MAX_MEMBERS) {
      throw new ApiError(
        409,
        'TRIP_FULL',
        'This trip has reached its 100-person limit.',
      );
    }

    const role = input.role ?? TripRole.Member;
    if (role !== TripRole.Editor && role !== TripRole.Member) {
      throw new ApiError(400, 'INVALID_TRIP_ROLE', 'Choose member or editor.');
    }

    const members = [
      ...this.plainMembers(trip),
      { userId, role, joinedAt: new Date() },
    ];
    await this.save(trip, { members });

    return {
      userId,
      name: this.displayName(user),
      avatarUrl: await this.resolveAvatarUrl(userId, user.avatarPhotoId),
      role,
      isYou: false,
    };
  }

  async createInvitation(trip: Trip, actorId: string) {
    this.requireOwner(trip, actorId);

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + INVITATION_DAYS * 86_400_000);
    await this.save(trip, {
      invitation: { tokenHash: hashToken(token), expiresAt },
    });

    return { token, expiresAt };
  }

  async revokeInvitation(trip: Trip, actorId: string): Promise<void> {
    this.requireOwner(trip, actorId);
    await this.save(trip, { invitation: null });
  }

  async preview(token: string) {
    const trip = await this.invitedTrip(token);
    const owner = await this.users.findById(trip.ownerId);

    return {
      name: trip.name,
      startDate: trip.startDate,
      numberOfDays: trip.numberOfDays,
      organizer: this.displayName(owner),
      expiresAt: trip.invitation!.expiresAt,
    };
  }

  async join(userId: string, token: string) {
    const trip = await this.invitedTrip(token);

    if (
      trip.ownerId === userId ||
      trip.members.some((member) => member.userId === userId)
    ) {
      return { tripId: trip.id };
    }

    if (trip.members.length >= MAX_MEMBERS) {
      throw new ApiError(
        409,
        'TRIP_FULL',
        'This trip has reached its 100-person limit.',
      );
    }

    const members = [
      ...this.plainMembers(trip),
      { userId, role: TripRole.Member, joinedAt: new Date() },
    ];
    await this.save(trip, { members });

    return { tripId: trip.id };
  }

  async changeRole(
    trip: Trip,
    actorId: string,
    memberId: string,
    input: ChangeMemberRoleDto,
  ): Promise<void> {
    this.requireOwner(trip, actorId);

    if (input.role !== TripRole.Editor && input.role !== TripRole.Member) {
      throw new ApiError(400, 'INVALID_TRIP_ROLE', 'Choose member or editor.');
    }

    const members = this.plainMembers(trip);
    const member = members.find((entry) => entry.userId === memberId);
    if (!member) {
      throw new ApiError(404, 'MEMBER_NOT_FOUND', 'The member was not found.');
    }

    member.role = input.role;
    await this.save(trip, { members });
  }

  async remove(trip: Trip, actorId: string, memberId: string): Promise<void> {
    if (memberId === trip.ownerId) {
      throw new ApiError(
        400,
        'OWNER_CANNOT_LEAVE',
        'The owner cannot leave the trip.',
      );
    }

    if (trip.ownerId !== actorId && memberId !== actorId) {
      throw this.ownerRequired();
    }

    const members = this.plainMembers(trip);
    const remaining = members.filter((member) => member.userId !== memberId);

    if (remaining.length === members.length) {
      throw new ApiError(404, 'MEMBER_NOT_FOUND', 'The member was not found.');
    }

    await this.save(trip, {
      members: remaining,
      ...(trip.ownerId === actorId ? { invitation: null } : {}),
    });
  }

  private async invitedTrip(token: string) {
    if (!INVITATION_PATTERN.test(token)) {
      throw this.invitationUnavailable();
    }

    const trip = await this.trips.findByInvitationTokenHash(hashToken(token));
    if (
      !trip ||
      !trip.invitation ||
      new Date(trip.invitation.expiresAt).getTime() <= Date.now()
    ) {
      throw this.invitationUnavailable();
    }

    return trip;
  }

  private requireOwner(trip: Trip, actorId: string): void {
    if (trip.ownerId !== actorId) {
      throw this.ownerRequired();
    }
  }

  private async save(
    trip: Trip,
    update: Record<string, unknown>,
  ): Promise<void> {
    const updated = await this.trips.updateWithVersion(
      trip.id,
      trip.version,
      update,
    );
    if (!updated) {
      throw new ApiError(
        409,
        'TRIP_VERSION_CONFLICT',
        'The trip changed. Refresh and try again.',
      );
    }
    await this.realtime?.emitTripEvent(trip.id, 'trip:updated', {
      tripId: trip.id,
      version: updated.version,
    });
  }

  private plainMembers(trip: Trip): TripMember[] {
    return trip.members.map((member) => ({
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
    }));
  }

  private async resolveAvatarUrl(
    userId: string,
    avatarPhotoId?: string | null,
  ): Promise<string | null> {
    if (!avatarPhotoId || !this.media) {
      return null;
    }
    const photo = await this.media.optional(userId, avatarPhotoId);
    return photo ? (photo.thumbnailUrl ?? photo.url) : null;
  }

  private displayName(
    user: { displayName?: string | null; email: string } | null,
  ): string {
    const name = user?.displayName?.trim();
    return name && name.length > 0
      ? name
      : (user?.email.split('@')[0] ?? 'Traveler');
  }

  private ownerRequired(): ApiError {
    return new ApiError(
      403,
      'TRIP_OWNER_REQUIRED',
      'Only the trip owner can manage members and invitations.',
    );
  }

  private invitationUnavailable(): ApiError {
    return new ApiError(
      404,
      'INVITATION_UNAVAILABLE',
      'This invitation has expired or been revoked. Ask the owner for a new link.',
    );
  }
}
