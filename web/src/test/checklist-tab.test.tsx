import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { ChecklistTab } from '../features/trips/checklist-tab';
import { setAccessToken } from '../lib/api-client';
import type { ChecklistItem, TripDetail } from '../types/api';

const makeTrip = (role: TripDetail['role']): TripDetail => ({
  id: 'trip-1',
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-18',
  numberOfDays: 3,
  status: 'active',
  version: 1,
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  role,
  memberCount: 3,
  note: null,
  startedAt: '2026-12-18T00:00:00.000Z',
  completedAt: null,
  days: [],
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const makeItem = (overrides: Partial<ChecklistItem> = {}): ChecklistItem => ({
  id: 'chk_1',
  tripId: 'trip-1',
  title: 'Sạc dự phòng',
  category: 'shared',
  quantity: 2,
  assigneeId: 'u2',
  assigneeName: 'Quốc Bảo',
  checked: false,
  checkedBy: null,
  checkedByName: null,
  checkedAt: null,
  version: 1,
  createdBy: 'u1',
  createdAt: '2026-12-18T00:00:00.000Z',
  updatedAt: '2026-12-18T00:00:00.000Z',
  ...overrides,
});

const renderChecklist = (role: TripDetail['role'], userId: string) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider
        value={{
          user: { id: userId, email: `${userId}@travelbag.app` },
          isLoading: false,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <ChecklistTab trip={makeTrip(role)} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
};

describe('ChecklistTab', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('allows owner to add an item assigned to a member and filter by mine or unchecked', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const items: ChecklistItem[] = [
      makeItem({
        id: 'chk_1',
        title: 'Hộ chiếu',
        category: 'documents',
        quantity: 1,
        assigneeId: 'u1',
        assigneeName: 'Dũng',
        checked: true,
        checkedBy: 'u1',
        checkedByName: 'Dũng',
      }),
    ];

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url.endsWith('/v1/trips/trip-1/members')) {
          return Promise.resolve(
            jsonResponse({
              members: [
                { userId: 'u1', name: 'Dũng', role: 'owner', isYou: true },
                {
                  userId: 'u2',
                  name: 'Quốc Bảo',
                  role: 'member',
                  isYou: false,
                },
              ],
              invitationExpiresAt: null,
            }),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/checklist') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              items,
              summary: {
                total: items.length,
                checked: items.filter((item) => item.checked).length,
                assignedToMe: items.filter((item) => item.assigneeId === 'u1')
                  .length,
                uncheckedAssignedToMe: items.filter(
                  (item) => item.assigneeId === 'u1' && !item.checked,
                ).length,
              },
            }),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/checklist') && method === 'POST') {
          const created = makeItem({
            id: 'chk_2',
            title: 'Lều cắm trại',
            category: 'shared',
            quantity: 1,
            assigneeId: 'u2',
            assigneeName: 'Quốc Bảo',
          });
          items.push(created);
          return Promise.resolve(jsonResponse(created, 201));
        }
        return Promise.resolve(jsonResponse({}));
      });

    renderChecklist('owner', 'u1');

    expect(await screen.findByText('Hộ chiếu')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên vật dụng'), 'Lều cắm trại');
    await user.selectOptions(screen.getByLabelText('Người phụ trách'), 'u2');
    await user.click(screen.getByRole('button', { name: 'Thêm' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/checklist'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            title: 'Lều cắm trại',
            category: 'shared',
            quantity: 1,
            assigneeId: 'u2',
          }),
        }),
      );
    });

    expect(await screen.findByText('Lều cắm trại')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Chưa xong/ }));
    expect(screen.queryByText('Hộ chiếu')).not.toBeInTheDocument();
    expect(screen.getByText('Lều cắm trại')).toBeInTheDocument();
  });

  it('lets member toggle only items assigned to self and hides add/edit/delete controls', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const myItem = makeItem({
      id: 'chk_mine',
      title: 'Sạc dự phòng',
      assigneeId: 'u2',
      assigneeName: 'Quốc Bảo',
      checked: false,
      version: 2,
    });
    const otherItem = makeItem({
      id: 'chk_other',
      title: 'Thuốc say xe',
      category: 'health',
      assigneeId: 'u1',
      assigneeName: 'Dũng',
      checked: false,
      version: 1,
    });

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url.endsWith('/v1/trips/trip-1/members')) {
          return Promise.resolve(
            jsonResponse({ members: [], invitationExpiresAt: null }),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/checklist') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              items: [myItem, otherItem],
              summary: {
                total: 2,
                checked: 0,
                assignedToMe: 1,
                uncheckedAssignedToMe: 1,
              },
            }),
          );
        }
        if (
          url.endsWith('/v1/trips/trip-1/checklist/chk_mine') &&
          method === 'PATCH'
        ) {
          return Promise.resolve(
            jsonResponse({ ...myItem, checked: true, version: 3 }),
          );
        }
        return Promise.resolve(jsonResponse({}));
      });

    renderChecklist('member', 'u2');

    expect(await screen.findByText('Sạc dự phòng')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tên vật dụng')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Xóa Sạc dự phòng')).not.toBeInTheDocument();

    const otherCheckbox = screen.getByRole('checkbox', {
      name: 'Đánh dấu Thuốc say xe',
    });
    expect(otherCheckbox).toBeDisabled();

    const myCheckbox = screen.getByRole('checkbox', {
      name: 'Đánh dấu Sạc dự phòng',
    });
    expect(myCheckbox).toBeEnabled();

    await user.click(myCheckbox);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/checklist/chk_mine'),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ checked: true, expectedVersion: 2 }),
        }),
      );
    });
  });

  it('shows a conflict banner with reload action on 409 version mismatch', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const item = makeItem({
      id: 'chk_1',
      title: 'Áo mưa',
      assigneeId: 'u1',
      assigneeName: 'Dũng',
      version: 1,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/trips/trip-1/members')) {
        return Promise.resolve(
          jsonResponse({ members: [], invitationExpiresAt: null }),
        );
      }
      if (url.endsWith('/v1/trips/trip-1/checklist') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            items: [item],
            summary: {
              total: 1,
              checked: 0,
              assignedToMe: 1,
              uncheckedAssignedToMe: 1,
            },
          }),
        );
      }
      if (
        url.endsWith('/v1/trips/trip-1/checklist/chk_1') &&
        method === 'PATCH'
      ) {
        return Promise.resolve(
          jsonResponse(
            {
              code: 'CHECKLIST_VERSION_CONFLICT',
              message: 'Conflict',
              currentVersion: 4,
            },
            409,
          ),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderChecklist('owner', 'u1');

    const checkbox = await screen.findByRole('checkbox', {
      name: 'Đánh dấu Áo mưa',
    });
    await user.click(checkbox);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'phiên bản hiện tại v4',
    );
    expect(
      screen.getByRole('button', { name: 'Tải bản mới nhất' }),
    ).toBeInTheDocument();
  });

  it('validates quantity input immediately on typing in both create and edit forms', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const item = makeItem({
      id: 'chk_1',
      title: 'Sạc dự phòng',
      quantity: 2,
      assigneeId: 'u1',
      assigneeName: 'Dũng',
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/v1/trips/trip-1/members')) {
        return Promise.resolve(
          jsonResponse({ members: [], invitationExpiresAt: null }),
        );
      }
      if (url.endsWith('/v1/trips/trip-1/checklist')) {
        return Promise.resolve(
          jsonResponse({
            items: [item],
            summary: {
              total: 1,
              checked: 0,
              assignedToMe: 1,
              uncheckedAssignedToMe: 1,
            },
          }),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderChecklist('owner', 'u1');
    expect(await screen.findByText('Sạc dự phòng')).toBeInTheDocument();

    const quantityInput = screen.getByLabelText('Số lượng');
    const addButton = screen.getByRole('button', { name: 'Thêm' });

    await user.clear(quantityInput);
    expect(screen.getByTestId('new-quantity-error')).toHaveTextContent(
      'Vui lòng nhập số lượng.',
    );
    expect(addButton).toBeDisabled();

    await user.type(quantityInput, '1000');
    expect(screen.getByTestId('new-quantity-error')).toHaveTextContent(
      'Số lượng phải từ 1 đến 999.',
    );
    expect(addButton).toBeDisabled();

    await user.clear(quantityInput);
    await user.type(quantityInput, '1.5');
    expect(screen.getByTestId('new-quantity-error')).toHaveTextContent(
      'Số lượng phải là số nguyên.',
    );
    expect(addButton).toBeDisabled();

    await user.clear(quantityInput);
    await user.type(quantityInput, '5');
    expect(screen.queryByTestId('new-quantity-error')).not.toBeInTheDocument();
    expect(addButton).toBeEnabled();

    // Inline edit form also validates immediately
    await user.click(screen.getByLabelText('Sửa Sạc dự phòng'));
    const editQuantityInput = screen.getByLabelText('Sửa số lượng');
    const saveButton = screen.getByRole('button', { name: 'Lưu' });

    await user.clear(editQuantityInput);
    await user.type(editQuantityInput, '0');
    expect(screen.getByTestId('edit-quantity-error')).toHaveTextContent(
      'Số lượng phải từ 1 đến 999.',
    );
    expect(saveButton).toBeDisabled();

    await user.clear(editQuantityInput);
    await user.type(editQuantityInput, '3');
    expect(screen.queryByTestId('edit-quantity-error')).not.toBeInTheDocument();
    expect(saveButton).toBeEnabled();
  });
});
