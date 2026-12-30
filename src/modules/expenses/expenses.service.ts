import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { ExpenseCategory } from '../../shared/enums/expense-category.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { NotificationKind } from '../notifications/notification.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { Trip } from '../trips/trip.schema';
import { TripsRepository } from '../trips/trips.repository';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import {
  CreateExpenseDto,
  CreateSettlementDto,
  ExpenseResponseDto,
  ExpenseSummaryResponseDto,
  SettlementResponseDto,
  TripExpensesListResponseDto,
  UpdateExpenseDto,
} from './dto/expense.dto';
import {
  computeNetBalances,
  computeSplits,
  minimizeCashFlow,
  type SplitInputItem,
} from './expense-math';
import { ExpensesRepository } from './expenses.repository';
import { TripExpense } from './trip-expense.schema';
import { TripSettlement } from './trip-settlement.schema';

const MAX_EXPENSES_PER_TRIP = 1000;
const DEFAULT_CURRENCY = 'VND';

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 11000;

@Injectable()
export class ExpensesService {
  constructor(
    private readonly repository: ExpensesRepository,
    private readonly trips: TripsRepository,
    private readonly users: UsersRepository,
    @Optional() private readonly realtime?: RealtimeEventsService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async list(trip: Trip, userId: string): Promise<TripExpensesListResponseDto> {
    const [expenses, settlements] = await Promise.all([
      this.repository.listExpenses(trip.id),
      this.repository.listSettlements(trip.id),
    ]);

    const role = this.trips.roleOf(trip, userId);
    const names = await this.resolveNames(
      this.collectUserIds(trip, expenses, settlements),
    );

    return {
      expenses: expenses.map((expense) =>
        this.toExpenseResponse(expense, names, userId, role),
      ),
      settlements: settlements.map((settlement) =>
        this.toSettlementResponse(settlement, names, userId, role),
      ),
    };
  }

  async summary(trip: Trip): Promise<ExpenseSummaryResponseDto> {
    const [expenses, settlements] = await Promise.all([
      this.repository.listExpenses(trip.id),
      this.repository.listSettlements(trip.id),
    ]);

    const memberIds = this.tripMemberIds(trip);
    const balances = computeNetBalances(memberIds, expenses, settlements);
    const cashFlow = minimizeCashFlow(balances);
    const names = await this.resolveNames(
      this.collectUserIds(trip, expenses, settlements),
    );

    const totalSpentMinor = expenses.reduce(
      (sum, entry) => sum + entry.amountMinor,
      0,
    );

    const categoryTotals = new Map<
      ExpenseCategory,
      { amountMinor: number; count: number }
    >();
    for (const entry of expenses) {
      const cat = entry.category ?? ExpenseCategory.Other;
      const bucket = categoryTotals.get(cat) ?? { amountMinor: 0, count: 0 };
      bucket.amountMinor += entry.amountMinor;
      bucket.count += 1;
      categoryTotals.set(cat, bucket);
    }

    const categoryBreakdown = Array.from(categoryTotals.entries())
      .map(([category, stats]) => ({
        category,
        amountMinor: stats.amountMinor,
        count: stats.count,
        percentage:
          totalSpentMinor > 0
            ? Math.round((stats.amountMinor / totalSpentMinor) * 1000) / 10
            : 0,
      }))
      .sort(
        (left, right) =>
          right.amountMinor - left.amountMinor ||
          left.category.localeCompare(right.category),
      );

    return {
      currency: DEFAULT_CURRENCY,
      totalSpentMinor,
      budgetMinor: trip.budgetMinor ?? null,
      expenseCount: expenses.length,
      settlementCount: settlements.length,
      algorithm: cashFlow.algorithm,
      categoryBreakdown,
      balances: balances.map((entry) => ({
        ...entry,
        userName: names.get(entry.userId) ?? 'Thành viên',
      })),
      transfers: cashFlow.transfers.map((transfer) => ({
        ...transfer,
        fromUserName: names.get(transfer.fromUserId) ?? 'Thành viên',
        toUserName: names.get(transfer.toUserId) ?? 'Thành viên',
      })),
    };
  }

  async createExpense(
    trip: Trip,
    userId: string,
    input: CreateExpenseDto,
  ): Promise<ExpenseResponseDto> {
    const title = input.title.trim();
    if (!title) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Expense title cannot be empty.',
      );
    }

    const role = this.trips.roleOf(trip, userId);
    const paidBy = input.paidBy.trim();

    if (role === TripRole.Member && paidBy !== userId) {
      throw new ApiError(
        403,
        'EXPENSE_PAYER_MISMATCH',
        'Members can only record expenses paid by themselves.',
      );
    }

    this.assertTripMember(trip, paidBy, 'EXPENSE_PAYER_NOT_MEMBER');
    for (const split of input.splits) {
      this.assertTripMember(
        trip,
        split.userId.trim(),
        'EXPENSE_PARTICIPANT_NOT_MEMBER',
      );
    }

    const normalizedSplits: SplitInputItem[] = input.splits.map((split) => ({
      userId: split.userId.trim(),
      amountMinor: split.amountMinor,
      share: split.share,
    }));

    const computedSplits = computeSplits(
      input.amountMinor,
      input.splitType,
      normalizedSplits,
    );

    if (
      (await this.repository.countExpenses(trip.id)) >= MAX_EXPENSES_PER_TRIP
    ) {
      throw new ApiError(
        400,
        'EXPENSES_FULL',
        `A trip can have at most ${MAX_EXPENSES_PER_TRIP} expenses.`,
      );
    }

    const id = input.id?.trim() || `exp_${randomUUID().replace(/-/g, '')}`;
    const note = input.note ? input.note.trim() || null : null;

    let created: TripExpense;
    try {
      created = await this.repository.createExpense({
        id,
        tripId: trip.id,
        title,
        amountMinor: input.amountMinor,
        currency: input.currency ?? DEFAULT_CURRENCY,
        category: input.category ?? ExpenseCategory.Other,
        paidBy,
        splitType: input.splitType,
        splits: computedSplits,
        expenseDate: input.expenseDate,
        note,
        version: 1,
        createdBy: userId,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          409,
          'EXPENSE_EXISTS',
          'An expense with this id already exists.',
        );
      }
      throw error;
    }

    await this.realtime?.emitTripEvent(trip.id, 'expense:updated', {
      tripId: trip.id,
      expenseId: created.id,
      actorId: userId,
    });

    if (this.notifications) {
      const recipients = new Set<string>([
        trip.ownerId,
        ...(trip.members ?? []).map((member) => member.userId),
      ]);
      for (const recipientId of recipients) {
        await this.notifications.dispatch({
          recipientId,
          actorId: userId,
          kind: NotificationKind.TripExpenseAdded,
          tripId: trip.id,
          title: `${title} (${trip.name})`,
          dedupeKey: `expense:${created.id}`,
        });
      }
    }

    const names = await this.resolveNames(
      this.collectUserIds(trip, [created], []),
    );
    return this.toExpenseResponse(created, names, userId, role);
  }

  async updateExpense(
    trip: Trip,
    userId: string,
    expenseId: string,
    input: UpdateExpenseDto,
  ): Promise<ExpenseResponseDto> {
    const existing = await this.repository.findExpense(trip.id, expenseId);
    if (!existing) {
      throw new ApiError(
        404,
        'EXPENSE_NOT_FOUND',
        'The expense was not found.',
      );
    }

    const role = this.trips.roleOf(trip, userId);
    if (role === TripRole.Member && existing.createdBy !== userId) {
      throw new ApiError(
        403,
        'EXPENSE_OWNER_REQUIRED',
        'Members can only edit expenses they created.',
      );
    }

    const hasChanges =
      input.title !== undefined ||
      input.amountMinor !== undefined ||
      input.category !== undefined ||
      input.paidBy !== undefined ||
      input.splitType !== undefined ||
      input.splits !== undefined ||
      input.expenseDate !== undefined ||
      input.note !== undefined;

    if (!hasChanges) {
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
          'Expense title cannot be empty.',
        );
      }
      patch.title = title;
    }

    if (input.paidBy !== undefined) {
      const nextPaidBy = input.paidBy.trim();
      if (role === TripRole.Member && nextPaidBy !== userId) {
        throw new ApiError(
          403,
          'EXPENSE_PAYER_MISMATCH',
          'Members can only set themselves as the payer.',
        );
      }
      this.assertTripMember(trip, nextPaidBy, 'EXPENSE_PAYER_NOT_MEMBER');
      patch.paidBy = nextPaidBy;
    }

    if (input.expenseDate !== undefined) {
      patch.expenseDate = input.expenseDate;
    }

    if (input.category !== undefined) {
      patch.category = input.category;
    }

    if (input.note !== undefined) {
      patch.note = input.note ? input.note.trim() || null : null;
    }

    const needsRecalc =
      input.amountMinor !== undefined ||
      input.splitType !== undefined ||
      input.splits !== undefined;

    if (needsRecalc) {
      const nextAmount = input.amountMinor ?? existing.amountMinor;
      const nextSplitType = input.splitType ?? existing.splitType;
      const rawSplits: SplitInputItem[] = input.splits
        ? input.splits.map((entry) => ({
            userId: entry.userId.trim(),
            amountMinor: entry.amountMinor,
            share: entry.share,
          }))
        : existing.splits.map((entry) => ({
            userId: entry.userId,
            amountMinor: entry.amountMinor,
            share: entry.share ?? undefined,
          }));

      for (const split of rawSplits) {
        this.assertTripMember(
          trip,
          split.userId,
          'EXPENSE_PARTICIPANT_NOT_MEMBER',
        );
      }

      patch.amountMinor = nextAmount;
      patch.splitType = nextSplitType;
      patch.splits = computeSplits(nextAmount, nextSplitType, rawSplits);
    }

    const updated = await this.repository.updateExpenseWithVersion(
      trip.id,
      expenseId,
      input.expectedVersion,
      patch,
    );

    if (!updated) {
      const latest = await this.repository.findExpense(trip.id, expenseId);
      if (!latest) {
        throw new ApiError(
          404,
          'EXPENSE_NOT_FOUND',
          'The expense was not found.',
        );
      }
      throw new ApiError(
        409,
        'EXPENSE_VERSION_CONFLICT',
        'This expense was updated by someone else. Reload and try again.',
        undefined,
        latest.version,
      );
    }

    await this.realtime?.emitTripEvent(trip.id, 'expense:updated', {
      tripId: trip.id,
      expenseId: updated.id,
      actorId: userId,
      version: updated.version,
    });

    const names = await this.resolveNames(
      this.collectUserIds(trip, [updated], []),
    );
    return this.toExpenseResponse(updated, names, userId, role);
  }

  async deleteExpense(
    trip: Trip,
    userId: string,
    expenseId: string,
  ): Promise<void> {
    const existing = await this.repository.findExpense(trip.id, expenseId);
    if (!existing) {
      throw new ApiError(
        404,
        'EXPENSE_NOT_FOUND',
        'The expense was not found.',
      );
    }

    const role = this.trips.roleOf(trip, userId);
    if (role === TripRole.Member && existing.createdBy !== userId) {
      throw new ApiError(
        403,
        'EXPENSE_OWNER_REQUIRED',
        'Members can only delete expenses they created.',
      );
    }

    await this.repository.deleteExpense(trip.id, expenseId);
    await this.realtime?.emitTripEvent(trip.id, 'expense:updated', {
      tripId: trip.id,
      expenseId,
      actorId: userId,
    });
  }

  async createSettlement(
    trip: Trip,
    userId: string,
    input: CreateSettlementDto,
  ): Promise<SettlementResponseDto> {
    const fromUserId = input.fromUserId.trim();
    const toUserId = input.toUserId.trim();

    if (fromUserId === toUserId) {
      throw new ApiError(
        400,
        'SETTLEMENT_SAME_USER',
        'Sender and recipient must be different trip members.',
      );
    }

    this.assertTripMember(
      trip,
      fromUserId,
      'SETTLEMENT_PARTICIPANT_NOT_MEMBER',
    );
    this.assertTripMember(trip, toUserId, 'SETTLEMENT_PARTICIPANT_NOT_MEMBER');

    const role = this.trips.roleOf(trip, userId);
    if (
      role === TripRole.Member &&
      fromUserId !== userId &&
      toUserId !== userId
    ) {
      throw new ApiError(
        403,
        'SETTLEMENT_PARTICIPANT_REQUIRED',
        'Members can only record settlements involving themselves.',
      );
    }

    const id = input.id?.trim() || `stl_${randomUUID().replace(/-/g, '')}`;
    const note = input.note ? input.note.trim() || null : null;
    const settledAt = input.settledAt ? new Date(input.settledAt) : new Date();

    let created: TripSettlement;
    try {
      created = await this.repository.createSettlement({
        id,
        tripId: trip.id,
        fromUserId,
        toUserId,
        amountMinor: input.amountMinor,
        currency: DEFAULT_CURRENCY,
        note,
        settledAt,
        createdBy: userId,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          409,
          'SETTLEMENT_EXISTS',
          'A settlement with this id already exists.',
        );
      }
      throw error;
    }

    await this.realtime?.emitTripEvent(trip.id, 'expense:updated', {
      tripId: trip.id,
      settlementId: created.id,
      actorId: userId,
    });

    const names = await this.resolveNames(
      this.collectUserIds(trip, [], [created]),
    );
    return this.toSettlementResponse(created, names, userId, role);
  }

  async deleteSettlement(
    trip: Trip,
    userId: string,
    settlementId: string,
  ): Promise<void> {
    const existing = await this.repository.findSettlement(
      trip.id,
      settlementId,
    );
    if (!existing) {
      throw new ApiError(
        404,
        'SETTLEMENT_NOT_FOUND',
        'The settlement was not found.',
      );
    }

    const role = this.trips.roleOf(trip, userId);
    if (role === TripRole.Member && existing.createdBy !== userId) {
      throw new ApiError(
        403,
        'SETTLEMENT_OWNER_REQUIRED',
        'Members can only delete settlements they recorded.',
      );
    }

    await this.repository.deleteSettlement(trip.id, settlementId);
    await this.realtime?.emitTripEvent(trip.id, 'expense:updated', {
      tripId: trip.id,
      settlementId,
      actorId: userId,
    });
  }

  private tripMemberIds(trip: Trip): string[] {
    const ids = new Set<string>([trip.ownerId]);
    for (const member of trip.members) {
      ids.add(member.userId);
    }
    return [...ids];
  }

  private assertTripMember(
    trip: Trip,
    candidateId: string,
    code: string,
  ): void {
    const isMember =
      trip.ownerId === candidateId ||
      trip.members.some((member) => member.userId === candidateId);
    if (!isMember) {
      throw new ApiError(
        400,
        code,
        'The selected user must be a member of this trip.',
      );
    }
  }

  private collectUserIds(
    trip: Trip,
    expenses: TripExpense[],
    settlements: TripSettlement[],
  ): string[] {
    const ids = new Set<string>(this.tripMemberIds(trip));
    for (const expense of expenses) {
      ids.add(expense.paidBy);
      ids.add(expense.createdBy);
      for (const split of expense.splits) {
        ids.add(split.userId);
      }
    }
    for (const settlement of settlements) {
      ids.add(settlement.fromUserId);
      ids.add(settlement.toUserId);
      ids.add(settlement.createdBy);
    }
    return [...ids];
  }

  private async resolveNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) {
      return new Map();
    }
    const users = await this.users.findManyByIds(ids);
    const names = new Map<string, string>();
    for (const user of users) {
      names.set(user._id.toString(), displayNameOf(user));
    }
    return names;
  }

  private toExpenseResponse(
    expense: TripExpense,
    names: Map<string, string>,
    callerId: string,
    role: TripRole | null,
  ): ExpenseResponseDto {
    const createdAt =
      expense.createdAt instanceof Date
        ? expense.createdAt.toISOString()
        : new Date().toISOString();
    const updatedAt =
      expense.updatedAt instanceof Date
        ? expense.updatedAt.toISOString()
        : createdAt;
    const canEdit =
      role === TripRole.Owner ||
      role === TripRole.Editor ||
      expense.createdBy === callerId;

    return {
      id: expense.id,
      tripId: expense.tripId,
      title: expense.title,
      amountMinor: expense.amountMinor,
      currency: expense.currency,
      category: expense.category ?? ExpenseCategory.Other,
      paidBy: expense.paidBy,
      paidByName: names.get(expense.paidBy) ?? 'Thành viên',
      splitType: expense.splitType,
      splits: expense.splits.map((split) => ({
        userId: split.userId,
        userName: names.get(split.userId) ?? 'Thành viên',
        amountMinor: split.amountMinor,
        share: split.share,
      })),
      expenseDate: expense.expenseDate,
      note: expense.note,
      version: expense.version,
      createdBy: expense.createdBy,
      canEdit,
      createdAt,
      updatedAt,
    };
  }

  private toSettlementResponse(
    settlement: TripSettlement,
    names: Map<string, string>,
    callerId: string,
    role: TripRole | null,
  ): SettlementResponseDto {
    const createdAt =
      settlement.createdAt instanceof Date
        ? settlement.createdAt.toISOString()
        : new Date().toISOString();
    const settledAt =
      settlement.settledAt instanceof Date
        ? settlement.settledAt.toISOString()
        : createdAt;
    const canDelete =
      role === TripRole.Owner ||
      role === TripRole.Editor ||
      settlement.createdBy === callerId;

    return {
      id: settlement.id,
      tripId: settlement.tripId,
      fromUserId: settlement.fromUserId,
      fromUserName: names.get(settlement.fromUserId) ?? 'Thành viên',
      toUserId: settlement.toUserId,
      toUserName: names.get(settlement.toUserId) ?? 'Thành viên',
      amountMinor: settlement.amountMinor,
      currency: settlement.currency,
      note: settlement.note,
      settledAt,
      createdBy: settlement.createdBy,
      canDelete,
      createdAt,
    };
  }
}
