import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { ChecklistCategory } from '../../shared/enums/checklist-category.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { Trip } from '../trips/trip.schema';
import { TripsRepository } from '../trips/trips.repository';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { ChecklistItem } from './checklist-item.schema';
import { ChecklistsRepository } from './checklists.repository';
import {
  ChecklistItemResponseDto,
  ChecklistListResponseDto,
  CreateChecklistItemDto,
  UpdateChecklistItemDto,
} from './dto/checklist.dto';

const MAX_CHECKLIST_ITEMS = 500;

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 11000;

@Injectable()
export class ChecklistsService {
  constructor(
    private readonly repository: ChecklistsRepository,
    private readonly trips: TripsRepository,
    private readonly users: UsersRepository,
    private readonly notifications: NotificationsService,
    @Optional() private readonly realtime?: RealtimeEventsService,
  ) {}

  async list(trip: Trip, userId: string): Promise<ChecklistListResponseDto> {
    const rows = await this.repository.listByTrip(trip.id);
    const names = await this.resolveNames(rows);
    const items = rows.map((row) => this.toResponse(row, names));

    let checked = 0;
    let assignedToMe = 0;
    let uncheckedAssignedToMe = 0;

    for (const row of rows) {
      if (row.checked) {
        checked += 1;
      }
      if (row.assigneeId === userId) {
        assignedToMe += 1;
        if (!row.checked) {
          uncheckedAssignedToMe += 1;
        }
      }
    }

    return {
      items,
      summary: {
        total: rows.length,
        checked,
        assignedToMe,
        uncheckedAssignedToMe,
      },
    };
  }

  async create(
    trip: Trip,
    userId: string,
    input: CreateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    const title = input.title.trim();
    if (!title) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Checklist item title cannot be empty.',
      );
    }

    const assigneeId = this.normalizeAssignee(trip, input.assigneeId);

    if ((await this.repository.countByTrip(trip.id)) >= MAX_CHECKLIST_ITEMS) {
      throw new ApiError(
        400,
        'CHECKLIST_FULL',
        `A trip can have at most ${MAX_CHECKLIST_ITEMS} checklist items.`,
      );
    }

    const id = input.id?.trim() || `chk_${randomUUID().replace(/-/g, '')}`;

    let created: ChecklistItem;
    try {
      created = await this.repository.create({
        id,
        tripId: trip.id,
        title,
        category: input.category ?? ChecklistCategory.Other,
        quantity: input.quantity ?? 1,
        assigneeId,
        checked: false,
        checkedBy: null,
        checkedAt: null,
        version: 1,
        createdBy: userId,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          409,
          'CHECKLIST_ITEM_EXISTS',
          'A checklist item with this id already exists.',
        );
      }
      throw error;
    }

    if (assigneeId && assigneeId !== userId) {
      await this.notifications.dispatch({
        recipientId: assigneeId,
        actorId: userId,
        kind: NotificationKind.ChecklistAssigned,
        tripId: trip.id,
        title: created.title,
        dedupeKey: `checklist:${created.id}:assign:${assigneeId}:v1`,
      });
    }

    await this.realtime?.emitTripEvent(trip.id, 'checklist:updated', {
      tripId: trip.id,
      itemId: created.id,
      actorId: userId,
    });

    const names = await this.resolveNames([created]);
    return this.toResponse(created, names);
  }

  async update(
    trip: Trip,
    userId: string,
    itemId: string,
    input: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    const existing = await this.repository.findOne(trip.id, itemId);
    if (!existing) {
      throw new ApiError(
        404,
        'CHECKLIST_ITEM_NOT_FOUND',
        'The checklist item was not found.',
      );
    }

    const role = this.trips.roleOf(trip, userId);
    const hasEditorialFields =
      input.title !== undefined ||
      input.category !== undefined ||
      input.quantity !== undefined ||
      input.assigneeId !== undefined;

    if (role === TripRole.Member) {
      if (hasEditorialFields) {
        throw new ApiError(
          403,
          'TRIP_EDIT_FORBIDDEN',
          'Only the trip owner or editors can edit checklist item details.',
        );
      }
      if (input.checked === undefined) {
        throw new ApiError(
          400,
          'NO_FIELDS_TO_UPDATE',
          'Provide checked status to update.',
        );
      }
      if (existing.assigneeId !== userId) {
        throw new ApiError(
          403,
          'CHECKLIST_ASSIGNEE_REQUIRED',
          'Members can only check or uncheck items assigned to themselves.',
        );
      }
    } else if (!hasEditorialFields && input.checked === undefined) {
      throw new ApiError(
        400,
        'NO_FIELDS_TO_UPDATE',
        'Provide at least one field to update.',
      );
    }

    const patch: Record<string, unknown> = {};

    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'Checklist item title cannot be empty.',
        );
      }
      patch.title = title;
    }

    if (input.category !== undefined) {
      patch.category = input.category;
    }

    if (input.quantity !== undefined) {
      patch.quantity = input.quantity;
    }

    if (input.assigneeId !== undefined) {
      patch.assigneeId = this.normalizeAssignee(trip, input.assigneeId);
    }

    if (input.checked !== undefined) {
      patch.checked = input.checked;
      patch.checkedBy = input.checked ? userId : null;
      patch.checkedAt = input.checked ? new Date() : null;
    }

    const updated = await this.repository.updateWithVersion(
      trip.id,
      itemId,
      input.expectedVersion,
      patch,
    );

    if (!updated) {
      const latest = await this.repository.findOne(trip.id, itemId);
      if (!latest) {
        throw new ApiError(
          404,
          'CHECKLIST_ITEM_NOT_FOUND',
          'The checklist item was not found.',
        );
      }
      throw new ApiError(
        409,
        'CHECKLIST_VERSION_CONFLICT',
        'This checklist item was updated by someone else. Reload and try again.',
        undefined,
        latest.version,
      );
    }

    if (
      updated.assigneeId &&
      updated.assigneeId !== existing.assigneeId &&
      updated.assigneeId !== userId
    ) {
      await this.notifications.dispatch({
        recipientId: updated.assigneeId,
        actorId: userId,
        kind: NotificationKind.ChecklistAssigned,
        tripId: trip.id,
        title: updated.title,
        dedupeKey: `checklist:${updated.id}:assign:${updated.assigneeId}:v${updated.version}`,
      });
    }

    await this.realtime?.emitTripEvent(trip.id, 'checklist:updated', {
      tripId: trip.id,
      itemId: updated.id,
      actorId: userId,
      version: updated.version,
    });

    const names = await this.resolveNames([updated]);
    return this.toResponse(updated, names);
  }

  async remove(trip: Trip, itemId: string): Promise<void> {
    const deleted = await this.repository.deleteOne(trip.id, itemId);
    if (!deleted) {
      throw new ApiError(
        404,
        'CHECKLIST_ITEM_NOT_FOUND',
        'The checklist item was not found.',
      );
    }
    await this.realtime?.emitTripEvent(trip.id, 'checklist:updated', {
      tripId: trip.id,
      itemId,
    });
  }

  private normalizeAssignee(
    trip: Trip,
    rawAssigneeId: string | null | undefined,
  ): string | null {
    if (rawAssigneeId === undefined || rawAssigneeId === null) {
      return null;
    }
    const trimmed = rawAssigneeId.trim();
    if (!trimmed) {
      return null;
    }
    const isMember =
      trip.ownerId === trimmed ||
      trip.members.some((member) => member.userId === trimmed);
    if (!isMember) {
      throw new ApiError(
        400,
        'CHECKLIST_ASSIGNEE_NOT_MEMBER',
        'The assignee must be a member of this trip.',
      );
    }
    return trimmed;
  }

  private async resolveNames(
    items: ChecklistItem[],
  ): Promise<Map<string, string>> {
    const ids = new Set<string>();
    for (const item of items) {
      if (item.assigneeId) ids.add(item.assigneeId);
      if (item.checkedBy) ids.add(item.checkedBy);
    }
    if (ids.size === 0) {
      return new Map();
    }
    const users = await this.users.findManyByIds([...ids]);
    const names = new Map<string, string>();
    for (const user of users) {
      names.set(user._id.toString(), displayNameOf(user));
    }
    return names;
  }

  private toResponse(
    item: ChecklistItem,
    names: Map<string, string>,
  ): ChecklistItemResponseDto {
    const createdAt =
      item.createdAt instanceof Date
        ? item.createdAt.toISOString()
        : new Date().toISOString();
    const updatedAt =
      item.updatedAt instanceof Date ? item.updatedAt.toISOString() : createdAt;

    return {
      id: item.id,
      tripId: item.tripId,
      title: item.title,
      category: item.category,
      quantity: item.quantity,
      assigneeId: item.assigneeId,
      assigneeName: item.assigneeId
        ? (names.get(item.assigneeId) ?? 'Thành viên')
        : null,
      checked: item.checked,
      checkedBy: item.checkedBy,
      checkedByName: item.checkedBy
        ? (names.get(item.checkedBy) ?? 'Thành viên')
        : null,
      checkedAt:
        item.checkedAt instanceof Date ? item.checkedAt.toISOString() : null,
      version: item.version,
      createdBy: item.createdBy,
      createdAt,
      updatedAt,
    };
  }
}
