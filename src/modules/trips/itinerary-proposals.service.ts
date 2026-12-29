import { Injectable, Optional } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { AddTripPlaceDto } from './dto/add-trip-place.dto';
import {
  CreateChangeRequestDto,
  ReviewChangeRequestDto,
} from './dto/change-request.dto';
import { UpdateTripPlaceDto } from './dto/update-trip-place.dto';
import {
  ChangeRequestAction,
  ChangeRequestStatus,
  ChangeRequestVoteValue,
  ItineraryChangeRequestDocument,
} from './itinerary-change-request.schema';
import { ItineraryChangeRequestsRepository } from './itinerary-change-requests.repository';
import { ItineraryDayDocument } from './itinerary-day.schema';
import { ItineraryRepository } from './itinerary.repository';
import { ItineraryService } from './itinerary.service';
import { assertPlaceTimes } from './trip-days.validator';
import { Trip } from './trip.schema';

@Injectable()
export class ItineraryProposalsService {
  constructor(
    private readonly proposals: ItineraryChangeRequestsRepository,
    private readonly itineraryRepo: ItineraryRepository,
    private readonly itinerary: ItineraryService,
    @Optional() private readonly users?: UsersRepository,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly realtime?: RealtimeEventsService,
  ) {}

  async list(trip: Trip, dayId: string, userId: string, status = 'pending') {
    await this.requireDay(trip.id, dayId);
    const filterStatus =
      status === 'all' ? undefined : ChangeRequestStatus.Pending;
    const rows = await this.proposals.listByDay(trip.id, dayId, filterStatus);
    return rows.map((row) => this.toResponse(trip, row, userId));
  }

  async create(
    trip: Trip,
    dayId: string,
    userId: string,
    input: CreateChangeRequestDto,
  ) {
    if (trip.status === TripStatus.Completed) {
      throw new ApiError(
        403,
        'TRIP_EDIT_FORBIDDEN',
        'Completed trips can no longer be edited.',
      );
    }

    const day = await this.requireDay(trip.id, dayId);
    const summary = this.validateAndSummarize(day, input.action, input.payload);
    const proposerName = await this.resolveUserName(userId);
    const id = `cr_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

    const existingPending = this.proposals.findPendingByProposer
      ? await this.proposals.findPendingByProposer(trip.id, day.dayId, userId)
      : [];
    const superseded = existingPending.filter((item) =>
      this.isSupersededBy(item, input.action, input.payload),
    );

    const recipients = Array.from(
      new Set<string>([
        trip.ownerId,
        ...(trip.members ?? []).map((member) => member.userId),
      ]),
    );

    if (superseded.length > 0) {
      await this.proposals.deleteByIds?.(
        trip.id,
        day.dayId,
        superseded.map((item) => item.id),
      );

      if (this.notifications) {
        await this.notifications.retract(
          superseded.flatMap((oldProposal) =>
            recipients.map((recipientId) => ({
              recipientId,
              actorId: userId,
              kind: NotificationKind.ChangeRequestCreated,
              tripId: trip.id,
              dedupeKey: `proposal-created:${oldProposal.id}`,
            })),
          ),
        );
      }
    }

    const created = await this.proposals.create({
      id,
      tripId: trip.id,
      dayId: day.dayId,
      dayNumber: day.dayNumber,
      proposerId: userId,
      proposerName,
      action: input.action,
      summary,
      reason: input.reason?.trim() || null,
      payload: input.payload,
      baseVersion: input.baseVersion,
    });

    await this.realtime?.emitTripEvent(trip.id, 'itinerary:updated', {
      tripId: trip.id,
      dayId: day.dayId,
      proposalId: created.id,
    });

    if (this.notifications) {
      for (const recipientId of recipients) {
        await this.notifications.dispatch({
          recipientId,
          actorId: userId,
          kind: NotificationKind.ChangeRequestCreated,
          tripId: trip.id,
          title: `${trip.name} — Ngày ${day.dayNumber}`,
          dedupeKey: `proposal-created:${created.id}`,
        });
      }
    }

    return {
      ...this.toResponse(trip, created, userId),
      supersededCount: superseded.length,
    };
  }

  async vote(
    trip: Trip,
    dayId: string,
    proposalId: string,
    userId: string,
    value: ChangeRequestVoteValue | null,
  ) {
    const existing = await this.requireProposal(trip.id, dayId, proposalId);
    if (existing.status !== ChangeRequestStatus.Pending) {
      throw new ApiError(
        409,
        'PROPOSAL_NOT_PENDING',
        'Voting is only allowed on pending proposals.',
      );
    }

    const userName = await this.resolveUserName(userId);
    const updated = await this.proposals.setVote(
      trip.id,
      dayId,
      proposalId,
      userId,
      value ? { userId, userName, value, votedAt: new Date() } : null,
    );

    if (!updated) {
      throw new ApiError(
        404,
        'PROPOSAL_NOT_FOUND',
        'The change proposal was not found.',
      );
    }

    await this.realtime?.emitTripEvent(trip.id, 'itinerary:updated', {
      tripId: trip.id,
      dayId,
      proposalId,
    });

    return this.toResponse(trip, updated, userId);
  }

  async approve(
    trip: Trip,
    dayId: string,
    proposalId: string,
    ownerId: string,
    input: ReviewChangeRequestDto,
  ) {
    if (trip.ownerId !== ownerId) {
      throw new ApiError(
        403,
        'TRIP_OWNER_REQUIRED',
        'Only the trip owner can approve change proposals.',
      );
    }

    const proposal = await this.requireProposal(trip.id, dayId, proposalId);
    if (proposal.status !== ChangeRequestStatus.Pending) {
      throw new ApiError(
        409,
        'PROPOSAL_NOT_PENDING',
        'This change proposal has already been resolved.',
      );
    }

    const day = await this.requireDay(trip.id, dayId);
    const updatedDay = await this.applyProposal(trip, day, proposal, ownerId);

    const reviewerName = await this.resolveUserName(ownerId);
    const updatedProposal = await this.proposals.updateStatus(
      trip.id,
      dayId,
      proposalId,
      {
        status: ChangeRequestStatus.Approved,
        reviewedBy: ownerId,
        reviewedByName: reviewerName,
        reviewNote: input.reviewNote?.trim() || null,
        reviewedAt: new Date(),
      },
    );

    if (this.notifications) {
      await this.notifications.dispatch({
        recipientId: proposal.proposerId,
        actorId: ownerId,
        kind: NotificationKind.ChangeRequestApproved,
        tripId: trip.id,
        title: `${trip.name} — Ngày ${proposal.dayNumber}`,
        dedupeKey: `proposal-approved:${proposal.id}`,
      });
    }

    return {
      proposal: this.toResponse(trip, updatedProposal ?? proposal, ownerId),
      day: updatedDay,
    };
  }

  async reject(
    trip: Trip,
    dayId: string,
    proposalId: string,
    ownerId: string,
    input: ReviewChangeRequestDto,
  ) {
    if (trip.ownerId !== ownerId) {
      throw new ApiError(
        403,
        'TRIP_OWNER_REQUIRED',
        'Only the trip owner can reject change proposals.',
      );
    }

    const proposal = await this.requireProposal(trip.id, dayId, proposalId);
    if (proposal.status !== ChangeRequestStatus.Pending) {
      throw new ApiError(
        409,
        'PROPOSAL_NOT_PENDING',
        'This change proposal has already been resolved.',
      );
    }

    const reviewerName = await this.resolveUserName(ownerId);
    const updated = await this.proposals.updateStatus(
      trip.id,
      dayId,
      proposalId,
      {
        status: ChangeRequestStatus.Rejected,
        reviewedBy: ownerId,
        reviewedByName: reviewerName,
        reviewNote: input.reviewNote?.trim() || null,
        reviewedAt: new Date(),
      },
    );

    await this.realtime?.emitTripEvent(trip.id, 'itinerary:updated', {
      tripId: trip.id,
      dayId,
      proposalId,
    });

    if (this.notifications) {
      await this.notifications.dispatch({
        recipientId: proposal.proposerId,
        actorId: ownerId,
        kind: NotificationKind.ChangeRequestRejected,
        tripId: trip.id,
        title: `${trip.name} — Ngày ${proposal.dayNumber}`,
        dedupeKey: `proposal-rejected:${proposal.id}`,
      });
    }

    return this.toResponse(trip, updated ?? proposal, ownerId);
  }

  async cancel(
    trip: Trip,
    dayId: string,
    proposalId: string,
    userId: string,
  ): Promise<void> {
    const proposal = await this.requireProposal(trip.id, dayId, proposalId);
    if (proposal.proposerId !== userId && trip.ownerId !== userId) {
      throw new ApiError(
        403,
        'PROPOSAL_CANCEL_FORBIDDEN',
        'Only the proposer or trip owner can cancel this proposal.',
      );
    }
    if (proposal.status !== ChangeRequestStatus.Pending) {
      throw new ApiError(
        409,
        'PROPOSAL_NOT_PENDING',
        'This change proposal has already been resolved.',
      );
    }

    await this.proposals.updateStatus(trip.id, dayId, proposalId, {
      status: ChangeRequestStatus.Cancelled,
      reviewedBy: userId,
      reviewedByName: await this.resolveUserName(userId),
      reviewedAt: new Date(),
    });

    await this.realtime?.emitTripEvent(trip.id, 'itinerary:updated', {
      tripId: trip.id,
      dayId,
      proposalId,
    });

    if (this.notifications) {
      const recipients = Array.from(
        new Set<string>([
          trip.ownerId,
          ...(trip.members ?? []).map((member) => member.userId),
        ]),
      );
      await this.notifications.retract(
        recipients.map((recipientId) => ({
          recipientId,
          actorId: proposal.proposerId,
          kind: NotificationKind.ChangeRequestCreated,
          tripId: trip.id,
          dedupeKey: `proposal-created:${proposal.id}`,
        })),
      );
    }
  }

  private isSupersededBy(
    existing: ItineraryChangeRequestDocument,
    nextAction: ChangeRequestAction,
    nextPayload: Record<string, unknown>,
  ): boolean {
    if (nextAction === ChangeRequestAction.PlacesReordered) {
      return existing.action === ChangeRequestAction.PlacesReordered;
    }

    if (
      nextAction === ChangeRequestAction.PlaceUpdated ||
      nextAction === ChangeRequestAction.PlaceRemoved
    ) {
      if (
        existing.action !== ChangeRequestAction.PlaceUpdated &&
        existing.action !== ChangeRequestAction.PlaceRemoved
      ) {
        return false;
      }
      const existingPlaceId =
        typeof existing.payload?.placeId === 'string'
          ? existing.payload.placeId.trim()
          : '';
      const nextPlaceId =
        typeof nextPayload.placeId === 'string'
          ? nextPayload.placeId.trim()
          : '';
      return Boolean(existingPlaceId) && existingPlaceId === nextPlaceId;
    }

    if (nextAction === ChangeRequestAction.PlaceAdded) {
      if (existing.action !== ChangeRequestAction.PlaceAdded) {
        return false;
      }
      const existingProviderId =
        typeof existing.payload?.providerPlaceId === 'string'
          ? existing.payload.providerPlaceId.trim()
          : '';
      const nextProviderId =
        typeof nextPayload.providerPlaceId === 'string'
          ? nextPayload.providerPlaceId.trim()
          : '';
      if (existingProviderId && nextProviderId) {
        return existingProviderId === nextProviderId;
      }
      const existingName =
        typeof existing.payload?.name === 'string'
          ? existing.payload.name.trim().toLowerCase()
          : '';
      const nextName =
        typeof nextPayload.name === 'string'
          ? nextPayload.name.trim().toLowerCase()
          : '';
      return Boolean(existingName) && existingName === nextName;
    }

    return false;
  }

  private async applyProposal(
    trip: Trip,
    day: ItineraryDayDocument,
    proposal: ItineraryChangeRequestDocument,
    ownerId: string,
  ) {
    const payload = proposal.payload;
    switch (proposal.action) {
      case ChangeRequestAction.PlaceAdded: {
        const dto: AddTripPlaceDto = {
          ...(payload as Omit<AddTripPlaceDto, 'expectedVersion'>),
          expectedVersion: day.version,
        };
        return this.itinerary.addPlace(trip, day.dayId, dto, ownerId);
      }
      case ChangeRequestAction.PlaceUpdated: {
        const placeId =
          typeof payload.placeId === 'string' ? payload.placeId : '';
        const updates = (payload.updates ?? {}) as Omit<
          UpdateTripPlaceDto,
          'expectedVersion'
        >;
        return this.itinerary.updatePlace(
          trip,
          day.dayId,
          placeId,
          { ...updates, expectedVersion: day.version },
          ownerId,
        );
      }
      case ChangeRequestAction.PlaceRemoved: {
        const placeId =
          typeof payload.placeId === 'string' ? payload.placeId : '';
        return this.itinerary.removePlace(
          trip,
          day.dayId,
          placeId,
          day.version,
          ownerId,
        );
      }
      case ChangeRequestAction.PlacesReordered: {
        const placeIds = Array.isArray(payload.placeIds)
          ? payload.placeIds.map((entry) => String(entry))
          : [];
        return this.itinerary.reorder(
          trip,
          day.dayId,
          placeIds,
          day.version,
          ownerId,
        );
      }
    }
  }

  private validateAndSummarize(
    day: ItineraryDayDocument,
    action: ChangeRequestAction,
    payload: Record<string, unknown>,
  ): string {
    switch (action) {
      case ChangeRequestAction.PlaceAdded: {
        assertPlaceTimes(payload);
        const name =
          typeof payload.name === 'string' && payload.name.trim()
            ? payload.name.trim()
            : 'Địa điểm mới';
        const start =
          typeof payload.startTime === 'string' && payload.startTime
            ? payload.startTime
            : null;
        const end =
          typeof payload.endTime === 'string' && payload.endTime
            ? payload.endTime
            : null;
        const timeText = start ? ` (${start}${end ? `–${end}` : ''})` : '';
        return `Đề xuất thêm "${name}"${timeText}`;
      }
      case ChangeRequestAction.PlaceUpdated: {
        const placeId =
          typeof payload.placeId === 'string' ? payload.placeId : '';
        const existing = day.places.find((entry) => entry.id === placeId);
        if (!existing) {
          throw new ApiError(404, 'PLACE_NOT_FOUND', 'The stop was not found.');
        }
        const updates = (payload.updates ?? {}) as Partial<UpdateTripPlaceDto>;
        assertPlaceTimes(updates);
        const label =
          (typeof updates.name === 'string' && updates.name.trim()) ||
          existing.name ||
          'Địa điểm';
        const timeText = updates.startTime
          ? ` (${updates.startTime}${updates.endTime ? `–${updates.endTime}` : ''})`
          : '';
        return `Đề xuất chỉnh sửa "${label}"${timeText}`;
      }
      case ChangeRequestAction.PlaceRemoved: {
        const placeId =
          typeof payload.placeId === 'string' ? payload.placeId : '';
        const existing = day.places.find((entry) => entry.id === placeId);
        if (!existing) {
          throw new ApiError(404, 'PLACE_NOT_FOUND', 'The stop was not found.');
        }
        return `Đề xuất xoá "${existing.name ?? 'Địa điểm'}"`;
      }
      case ChangeRequestAction.PlacesReordered: {
        const placeIds = Array.isArray(payload.placeIds)
          ? payload.placeIds
          : [];
        if (placeIds.length !== day.places.length) {
          throw new ApiError(
            400,
            'PLACE_ORDER_MISMATCH',
            'The order must list every stop of the day exactly once.',
          );
        }
        return `Đề xuất sắp xếp lại ${placeIds.length} điểm dừng`;
      }
    }
  }

  private async requireDay(
    tripId: string,
    dayId: string,
  ): Promise<ItineraryDayDocument> {
    const day = await this.itineraryRepo.findDay(tripId, dayId);
    if (!day) {
      throw new ApiError(
        404,
        'ITINERARY_DAY_NOT_FOUND',
        'The itinerary day was not found.',
      );
    }
    return day;
  }

  private async requireProposal(
    tripId: string,
    dayId: string,
    proposalId: string,
  ): Promise<ItineraryChangeRequestDocument> {
    const proposal = await this.proposals.findOne(tripId, dayId, proposalId);
    if (!proposal) {
      throw new ApiError(
        404,
        'PROPOSAL_NOT_FOUND',
        'The change proposal was not found.',
      );
    }
    return proposal;
  }

  private async resolveUserName(userId: string): Promise<string> {
    if (!this.users || !isValidObjectId(userId)) {
      return 'Thành viên';
    }
    const user = await this.users.findById(userId);
    return displayNameOf(user);
  }

  private toResponse(
    trip: Trip,
    row: ItineraryChangeRequestDocument,
    userId: string,
  ) {
    const votes = row.votes ?? [];
    const upVotes = votes.filter((vote) => vote.value === 'up').length;
    const downVotes = votes.filter((vote) => vote.value === 'down').length;
    const myVote = votes.find((vote) => vote.userId === userId)?.value ?? null;
    const totalVotes = upVotes + downVotes;

    return {
      id: row.id,
      tripId: row.tripId,
      dayId: row.dayId,
      dayNumber: row.dayNumber,
      proposerId: row.proposerId,
      proposerName: row.proposerName,
      action: row.action,
      summary: row.summary,
      reason: row.reason ?? null,
      payload: row.payload,
      baseVersion: row.baseVersion,
      status: row.status,
      upVotes,
      downVotes,
      totalVotes,
      approvalPercent:
        totalVotes > 0 ? Math.round((upVotes / totalVotes) * 100) : null,
      myVote,
      votes: votes.map((vote) => ({
        userId: vote.userId,
        userName: vote.userName,
        value: vote.value,
      })),
      canApprove:
        trip.ownerId === userId && row.status === ChangeRequestStatus.Pending,
      canCancel:
        (row.proposerId === userId || trip.ownerId === userId) &&
        row.status === ChangeRequestStatus.Pending,
      reviewedByName: row.reviewedByName ?? null,
      reviewNote: row.reviewNote ?? null,
      reviewedAt: row.reviewedAt ?? null,
      createdAt: row.createdAt ?? new Date(),
    };
  }
}
