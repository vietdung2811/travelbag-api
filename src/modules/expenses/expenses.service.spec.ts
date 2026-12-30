import { ApiError } from '../../common/errors/api-error';
import { ExpenseCategory } from '../../shared/enums/expense-category.enum';
import { ExpenseSplitType } from '../../shared/enums/expense-split-type.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import type { Trip } from '../trips/trip.schema';
import type { TripsRepository } from '../trips/trips.repository';
import type { UserDocument } from '../users/user.schema';
import type { UsersRepository } from '../users/users.repository';
import type { ExpensesRepository } from './expenses.repository';
import { ExpensesService } from './expenses.service';
import type { TripExpense } from './trip-expense.schema';
import type { TripSettlement } from './trip-settlement.schema';

const makeTrip = (): Trip => ({
  id: 'trip-1',
  ownerId: 'owner-1',
  members: [
    { userId: 'editor-1', role: TripRole.Editor, joinedAt: new Date() },
    { userId: 'member-1', role: TripRole.Member, joinedAt: new Date() },
  ],
  invitation: null,
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-18',
  numberOfDays: 3,
  destinations: [],
  note: null,
  status: TripStatus.Active,
  startedAt: new Date(),
  completedAt: null,
  version: 1,
});

const makeExpense = (overrides: Partial<TripExpense> = {}): TripExpense => ({
  id: 'exp_1',
  tripId: 'trip-1',
  title: 'Lẩu gà lá é',
  amountMinor: 300_000,
  currency: 'VND',
  paidBy: 'owner-1',
  splitType: ExpenseSplitType.Equal,
  splits: [
    { userId: 'editor-1', amountMinor: 100_000, share: null },
    { userId: 'member-1', amountMinor: 100_000, share: null },
    { userId: 'owner-1', amountMinor: 100_000, share: null },
  ],
  expenseDate: '2026-12-18',
  note: null,
  version: 1,
  createdBy: 'owner-1',
  createdAt: new Date('2026-12-18T10:00:00.000Z'),
  updatedAt: new Date('2026-12-18T10:00:00.000Z'),
  ...overrides,
});

const makeSettlement = (
  overrides: Partial<TripSettlement> = {},
): TripSettlement => ({
  id: 'stl_1',
  tripId: 'trip-1',
  fromUserId: 'member-1',
  toUserId: 'owner-1',
  amountMinor: 100_000,
  currency: 'VND',
  note: null,
  settledAt: new Date('2026-12-18T12:00:00.000Z'),
  createdBy: 'member-1',
  createdAt: new Date('2026-12-18T12:00:00.000Z'),
  updatedAt: new Date('2026-12-18T12:00:00.000Z'),
  ...overrides,
});

const makeUserDoc = (id: string, displayName: string): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id}@travelbag.app`,
    displayName,
  }) as unknown as UserDocument;

describe('ExpensesService', () => {
  const createHarness = () => {
    const repository = {
      listExpenses: jest.fn(),
      findExpense: jest.fn(),
      countExpenses: jest.fn(),
      createExpense: jest.fn(),
      updateExpenseWithVersion: jest.fn(),
      deleteExpense: jest.fn(),
      listSettlements: jest.fn(),
      findSettlement: jest.fn(),
      createSettlement: jest.fn(),
      deleteSettlement: jest.fn(),
    } as unknown as jest.Mocked<ExpensesRepository>;

    const trips = {
      roleOf: jest.fn((trip: Trip, userId: string) => {
        if (trip.ownerId === userId) return TripRole.Owner;
        return trip.members.find((m) => m.userId === userId)?.role ?? null;
      }),
    } as unknown as jest.Mocked<TripsRepository>;

    const users = {
      findManyByIds: jest.fn((ids: string[]) =>
        Promise.resolve(ids.map((id) => makeUserDoc(id, `User ${id}`))),
      ),
    } as unknown as jest.Mocked<UsersRepository>;

    const service = new ExpensesService(repository, trips, users);
    return { service, repository };
  };

  it('allows member to create an expense paid by themselves and rejects another payer with 403', async () => {
    const { service, repository } = createHarness();
    repository.countExpenses.mockResolvedValue(0);
    repository.createExpense.mockImplementation((input) =>
      Promise.resolve({
        ...input,
        createdAt: new Date('2026-12-18T10:00:00.000Z'),
        updatedAt: new Date('2026-12-18T10:00:00.000Z'),
      }),
    );

    await expect(
      service.createExpense(makeTrip(), 'member-1', {
        title: 'Cà phê sáng',
        amountMinor: 120_000,
        paidBy: 'owner-1',
        splitType: ExpenseSplitType.Equal,
        splits: [{ userId: 'owner-1' }, { userId: 'member-1' }],
        expenseDate: '2026-12-18',
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'EXPENSE_PAYER_MISMATCH',
    });

    const created = await service.createExpense(makeTrip(), 'member-1', {
      title: 'Cà phê sáng',
      amountMinor: 100_000,
      paidBy: 'member-1',
      splitType: ExpenseSplitType.Equal,
      splits: [
        { userId: 'owner-1' },
        { userId: 'editor-1' },
        { userId: 'member-1' },
      ],
      expenseDate: '2026-12-18',
    });

    expect(created.paidBy).toBe('member-1');
    expect(created.splits.reduce((s, x) => s + x.amountMinor, 0)).toBe(100_000);
    expect(created.canEdit).toBe(true);
  });

  it('rejects non-member payer or participant with 400', async () => {
    const { service } = createHarness();

    await expect(
      service.createExpense(makeTrip(), 'owner-1', {
        title: 'Taxi',
        amountMinor: 50_000,
        paidBy: 'owner-1',
        splitType: ExpenseSplitType.Equal,
        splits: [{ userId: 'owner-1' }, { userId: 'stranger-1' }],
        expenseDate: '2026-12-18',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'EXPENSE_PARTICIPANT_NOT_MEMBER',
    });
  });

  it('enforces member ownership on update/delete and optimistic lock 409 with currentVersion', async () => {
    const { service, repository } = createHarness();
    repository.findExpense.mockResolvedValue(
      makeExpense({ createdBy: 'owner-1', version: 2 }),
    );

    await expect(
      service.updateExpense(makeTrip(), 'member-1', 'exp_1', {
        title: 'Sửa trái phép',
        expectedVersion: 2,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'EXPENSE_OWNER_REQUIRED',
    });

    await expect(
      service.deleteExpense(makeTrip(), 'member-1', 'exp_1'),
    ).rejects.toMatchObject({
      status: 403,
      code: 'EXPENSE_OWNER_REQUIRED',
    });

    repository.findExpense
      .mockResolvedValueOnce(makeExpense({ version: 2 }))
      .mockResolvedValueOnce(makeExpense({ version: 3 }));
    repository.updateExpenseWithVersion.mockResolvedValue(null);

    try {
      await service.updateExpense(makeTrip(), 'owner-1', 'exp_1', {
        title: 'Bản cũ',
        expectedVersion: 1,
      });
      fail('Expected version conflict');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(409);
      expect((error as ApiError).code).toBe('EXPENSE_VERSION_CONFLICT');
      expect((error as ApiError).currentVersion).toBe(3);
    }
  });

  it('enforces settlement participant rule for members and computes minimized summary', async () => {
    const { service, repository } = createHarness();

    await expect(
      service.createSettlement(makeTrip(), 'member-1', {
        fromUserId: 'editor-1',
        toUserId: 'owner-1',
        amountMinor: 100_000,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'SETTLEMENT_PARTICIPANT_REQUIRED',
    });

    repository.listExpenses.mockResolvedValue([makeExpense()]);
    repository.listSettlements.mockResolvedValue([makeSettlement()]);

    const summary = await service.summary(makeTrip());

    expect(summary.totalSpentMinor).toBe(300_000);
    expect(summary.budgetMinor).toBeNull();
    expect(summary.categoryBreakdown).toEqual([
      {
        category: ExpenseCategory.Other,
        amountMinor: 300_000,
        count: 1,
        percentage: 100,
      },
    ]);
    expect(summary.algorithm).toBe('dp-bitmask');
    expect(summary.transfers).toEqual([
      {
        fromUserId: 'editor-1',
        fromUserName: 'User editor-1',
        toUserId: 'owner-1',
        toUserName: 'User owner-1',
        amountMinor: 100_000,
      },
    ]);
  });

  it('computes sorted category breakdown and returns trip budgetMinor in summary', async () => {
    const { service, repository } = createHarness();
    repository.listExpenses.mockResolvedValue([
      makeExpense({
        id: 'exp_food_1',
        amountMinor: 250_000,
        category: ExpenseCategory.Food,
        splits: [{ userId: 'owner-1', amountMinor: 250_000, share: null }],
      }),
      makeExpense({
        id: 'exp_lodging_1',
        amountMinor: 600_000,
        category: ExpenseCategory.Lodging,
        splits: [{ userId: 'owner-1', amountMinor: 600_000, share: null }],
      }),
      makeExpense({
        id: 'exp_food_2',
        amountMinor: 150_000,
        category: ExpenseCategory.Food,
        splits: [{ userId: 'owner-1', amountMinor: 150_000, share: null }],
      }),
    ]);
    repository.listSettlements.mockResolvedValue([]);

    const summary = await service.summary({
      ...makeTrip(),
      budgetMinor: 1_500_000,
    });

    expect(summary.budgetMinor).toBe(1_500_000);
    expect(summary.totalSpentMinor).toBe(1_000_000);
    expect(summary.categoryBreakdown).toEqual([
      {
        category: ExpenseCategory.Lodging,
        amountMinor: 600_000,
        count: 1,
        percentage: 60,
      },
      {
        category: ExpenseCategory.Food,
        amountMinor: 400_000,
        count: 2,
        percentage: 40,
      },
    ]);
  });
});
