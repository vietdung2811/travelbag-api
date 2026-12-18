import { ApiError } from '../../common/errors/api-error';
import { ChecklistCategory } from '../../shared/enums/checklist-category.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import { NotificationKind } from '../notifications/notification.schema';
import type { NotificationsService } from '../notifications/notifications.service';
import type { Trip } from '../trips/trip.schema';
import type { TripsRepository } from '../trips/trips.repository';
import type { UserDocument } from '../users/user.schema';
import type { UsersRepository } from '../users/users.repository';
import type { ChecklistItem } from './checklist-item.schema';
import type { ChecklistsRepository } from './checklists.repository';
import { ChecklistsService } from './checklists.service';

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
  status: TripStatus.Draft,
  startedAt: null,
  completedAt: null,
  version: 1,
});

const makeItem = (overrides: Partial<ChecklistItem> = {}): ChecklistItem => ({
  id: 'chk_1',
  tripId: 'trip-1',
  title: 'Hộ chiếu & CCCD',
  category: ChecklistCategory.Documents,
  quantity: 1,
  assigneeId: 'member-1',
  checked: false,
  checkedBy: null,
  checkedAt: null,
  version: 1,
  createdBy: 'owner-1',
  createdAt: new Date('2026-12-18T00:00:00.000Z'),
  updatedAt: new Date('2026-12-18T00:00:00.000Z'),
  ...overrides,
});

const makeUserDoc = (id: string, displayName: string): UserDocument =>
  ({
    _id: { toString: () => id },
    email: `${id}@travelbag.app`,
    displayName,
  }) as unknown as UserDocument;

describe('ChecklistsService', () => {
  const createHarness = () => {
    const repository = {
      listByTrip: jest.fn(),
      findOne: jest.fn(),
      countByTrip: jest.fn(),
      create: jest.fn(),
      updateWithVersion: jest.fn(),
      deleteOne: jest.fn(),
    } as unknown as jest.Mocked<ChecklistsRepository>;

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

    const dispatchNotification = jest.fn().mockResolvedValue(true);
    const notifications = {
      dispatch: dispatchNotification,
    } as unknown as jest.Mocked<NotificationsService>;

    const service = new ChecklistsService(
      repository,
      trips,
      users,
      notifications,
    );

    return {
      service,
      repository,
      trips,
      users,
      dispatchNotification,
    };
  };

  it('lists items with resolved names and summary counts', async () => {
    const { service, repository } = createHarness();
    repository.listByTrip.mockResolvedValue([
      makeItem({ id: 'chk_1', assigneeId: 'member-1', checked: false }),
      makeItem({
        id: 'chk_2',
        assigneeId: 'member-1',
        checked: true,
        checkedBy: 'member-1',
        checkedAt: new Date('2026-12-18T01:00:00.000Z'),
      }),
      makeItem({ id: 'chk_3', assigneeId: null, checked: false }),
    ]);

    const result = await service.list(makeTrip(), 'member-1');

    expect(result.summary).toEqual({
      total: 3,
      checked: 1,
      assignedToMe: 2,
      uncheckedAssignedToMe: 1,
    });
    expect(result.items[0].assigneeName).toBe('User member-1');
    expect(result.items[1].checkedByName).toBe('User member-1');
    expect(result.items[2].assigneeName).toBeNull();
  });

  it('creates an item assigned to a trip member and dispatches assignment notification', async () => {
    const { service, repository, dispatchNotification } = createHarness();
    repository.countByTrip.mockResolvedValue(0);
    repository.create.mockImplementation((input) =>
      Promise.resolve({
        ...input,
        createdAt: new Date('2026-12-18T00:00:00.000Z'),
        updatedAt: new Date('2026-12-18T00:00:00.000Z'),
      }),
    );

    const created = await service.create(makeTrip(), 'owner-1', {
      title: '  Áo khoác gió  ',
      category: ChecklistCategory.Clothing,
      quantity: 2,
      assigneeId: 'member-1',
    });

    expect(created.title).toBe('Áo khoác gió');
    expect(created.category).toBe(ChecklistCategory.Clothing);
    expect(created.quantity).toBe(2);
    expect(created.assigneeId).toBe('member-1');
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'member-1',
        actorId: 'owner-1',
        kind: NotificationKind.ChecklistAssigned,
        tripId: 'trip-1',
      }),
    );
  });

  it('rejects assigning an item to a user who is not a trip member', async () => {
    const { service } = createHarness();

    await expect(
      service.create(makeTrip(), 'owner-1', {
        title: 'Thuốc cảm',
        assigneeId: 'stranger-99',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'CHECKLIST_ASSIGNEE_NOT_MEMBER',
    });
  });

  it('allows member to toggle checked on an item assigned to themselves', async () => {
    const { service, repository } = createHarness();
    const existing = makeItem({
      assigneeId: 'member-1',
      checked: false,
      version: 2,
    });
    repository.findOne.mockResolvedValue(existing);
    repository.updateWithVersion.mockResolvedValue({
      ...existing,
      checked: true,
      checkedBy: 'member-1',
      checkedAt: new Date('2026-12-18T02:00:00.000Z'),
      version: 3,
    });

    const updated = await service.update(makeTrip(), 'member-1', 'chk_1', {
      checked: true,
      expectedVersion: 2,
    });

    expect(updated.checked).toBe(true);
    expect(updated.checkedBy).toBe('member-1');
    expect(updated.version).toBe(3);
  });

  it('forbids member from toggling checked on an item assigned to someone else or unassigned', async () => {
    const { service, repository } = createHarness();
    repository.findOne.mockResolvedValue(
      makeItem({ assigneeId: 'editor-1', version: 1 }),
    );

    await expect(
      service.update(makeTrip(), 'member-1', 'chk_1', {
        checked: true,
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'CHECKLIST_ASSIGNEE_REQUIRED',
    });

    repository.findOne.mockResolvedValue(
      makeItem({ assigneeId: null, version: 1 }),
    );

    await expect(
      service.update(makeTrip(), 'member-1', 'chk_1', {
        checked: true,
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'CHECKLIST_ASSIGNEE_REQUIRED',
    });
  });

  it('forbids member from editing item title, category, quantity, or assignee', async () => {
    const { service, repository } = createHarness();
    repository.findOne.mockResolvedValue(
      makeItem({ assigneeId: 'member-1', version: 1 }),
    );

    await expect(
      service.update(makeTrip(), 'member-1', 'chk_1', {
        title: 'Đổi tên',
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'TRIP_EDIT_FORBIDDEN',
    });
  });

  it('throws 409 CHECKLIST_VERSION_CONFLICT with currentVersion on stale expectedVersion', async () => {
    const { service, repository } = createHarness();
    repository.findOne
      .mockResolvedValueOnce(makeItem({ version: 4 }))
      .mockResolvedValueOnce(makeItem({ version: 5 }));
    repository.updateWithVersion.mockResolvedValue(null);

    try {
      await service.update(makeTrip(), 'owner-1', 'chk_1', {
        checked: true,
        expectedVersion: 3,
      });
      fail('Expected version conflict');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(409);
      expect((error as ApiError).code).toBe('CHECKLIST_VERSION_CONFLICT');
      expect((error as ApiError).currentVersion).toBe(5);
    }
  });

  it('allows owner or editor to reassign an item and notifies the new assignee', async () => {
    const { service, repository, dispatchNotification } = createHarness();
    const existing = makeItem({ assigneeId: null, version: 1 });
    repository.findOne.mockResolvedValue(existing);
    repository.updateWithVersion.mockResolvedValue({
      ...existing,
      assigneeId: 'member-1',
      version: 2,
    });

    const updated = await service.update(makeTrip(), 'editor-1', 'chk_1', {
      assigneeId: 'member-1',
      expectedVersion: 1,
    });

    expect(updated.assigneeId).toBe('member-1');
    expect(dispatchNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'member-1',
        actorId: 'editor-1',
        kind: NotificationKind.ChecklistAssigned,
      }),
    );
  });

  it('removes an item or throws 404 when missing', async () => {
    const { service, repository } = createHarness();
    repository.deleteOne
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await expect(service.remove(makeTrip(), 'chk_1')).resolves.toBeUndefined();
    await expect(service.remove(makeTrip(), 'missing')).rejects.toMatchObject({
      status: 404,
      code: 'CHECKLIST_ITEM_NOT_FOUND',
    });
  });
});
