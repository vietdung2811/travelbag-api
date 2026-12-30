import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { ExpensesTab } from '../features/trips/expenses-tab';
import { setAccessToken } from '../lib/api-client';
import type { TripDetail } from '../types/api';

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

const renderExpenses = (role: TripDetail['role'], userId: string) => {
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
        <ExpensesTab trip={makeTrip(role)} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
};

describe('ExpensesTab', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('creates an equal-split expense and marks a suggested transfer as settled', async () => {
    setAccessToken('token');
    const user = userEvent.setup();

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
        if (url.endsWith('/v1/trips/trip-1/expenses') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({ expenses: [], settlements: [] }),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/expenses/summary')) {
          return Promise.resolve(
            jsonResponse({
              currency: 'VND',
              totalSpentMinor: 300_000,
              expenseCount: 1,
              settlementCount: 0,
              algorithm: 'dp-bitmask',
              balances: [
                {
                  userId: 'u1',
                  userName: 'Dũng',
                  paidMinor: 300_000,
                  owedMinor: 150_000,
                  settledOutMinor: 0,
                  settledInMinor: 0,
                  netMinor: 150_000,
                },
                {
                  userId: 'u2',
                  userName: 'Quốc Bảo',
                  paidMinor: 0,
                  owedMinor: 150_000,
                  settledOutMinor: 0,
                  settledInMinor: 0,
                  netMinor: -150_000,
                },
              ],
              transfers: [
                {
                  fromUserId: 'u2',
                  fromUserName: 'Quốc Bảo',
                  toUserId: 'u1',
                  toUserName: 'Dũng',
                  amountMinor: 150_000,
                },
              ],
            }),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/expenses') && method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                id: 'exp_1',
                tripId: 'trip-1',
                title: 'Lẩu gà lá é',
                amountMinor: 300_000,
                currency: 'VND',
                paidBy: 'u1',
                paidByName: 'Dũng',
                splitType: 'equal',
                splits: [
                  {
                    userId: 'u1',
                    userName: 'Dũng',
                    amountMinor: 150_000,
                    share: null,
                  },
                  {
                    userId: 'u2',
                    userName: 'Quốc Bảo',
                    amountMinor: 150_000,
                    share: null,
                  },
                ],
                expenseDate: '2026-12-18',
                note: null,
                version: 1,
                createdBy: 'u1',
                canEdit: true,
                createdAt: '2026-12-18T10:00:00.000Z',
                updatedAt: '2026-12-18T10:00:00.000Z',
              },
              201,
            ),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/settlements') && method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                id: 'stl_1',
                tripId: 'trip-1',
                fromUserId: 'u2',
                fromUserName: 'Quốc Bảo',
                toUserId: 'u1',
                toUserName: 'Dũng',
                amountMinor: 150_000,
                currency: 'VND',
                note: 'Thanh toán theo đề xuất tối ưu',
                settledAt: '2026-12-18T11:00:00.000Z',
                createdBy: 'u1',
                canDelete: true,
                createdAt: '2026-12-18T11:00:00.000Z',
              },
              201,
            ),
          );
        }
        return Promise.resolve(jsonResponse({}));
      });

    renderExpenses('owner', 'u1');

    expect(
      await screen.findByRole('button', { name: 'Đánh dấu đã trả' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên khoản chi'), 'Lẩu gà lá é');
    await user.type(screen.getByLabelText('Số tiền VND'), '300000');
    await user.click(
      screen.getByRole('button', { name: 'Ghi nhận khoản chi' }),
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/expenses'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"amountMinor":300000'),
        }),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Đánh dấu đã trả' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/settlements'),
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"fromUserId":"u2"'),
        }),
      );
    });
  });

  it('locks payer to self for member role and validates exact split sum before submit', async () => {
    setAccessToken('token');
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.endsWith('/v1/trips/trip-1/members')) {
        return Promise.resolve(
          jsonResponse({
            members: [
              { userId: 'u1', name: 'Dũng', role: 'owner', isYou: false },
              { userId: 'u2', name: 'Quốc Bảo', role: 'member', isYou: true },
            ],
            invitationExpiresAt: null,
          }),
        );
      }
      if (url.endsWith('/v1/trips/trip-1/expenses')) {
        return Promise.resolve(jsonResponse({ expenses: [], settlements: [] }));
      }
      if (url.endsWith('/v1/trips/trip-1/expenses/summary')) {
        return Promise.resolve(
          jsonResponse({
            currency: 'VND',
            totalSpentMinor: 0,
            expenseCount: 0,
            settlementCount: 0,
            algorithm: 'dp-bitmask',
            balances: [],
            transfers: [
              {
                fromUserId: 'u3',
                fromUserName: 'Minh Anh',
                toUserId: 'u1',
                toUserName: 'Dũng',
                amountMinor: 50_000,
              },
            ],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderExpenses('member', 'u2');

    const payerSelect = await screen.findByLabelText('Người trả tiền');
    expect(payerSelect).toBeDisabled();
    await waitFor(() => {
      expect(payerSelect).toHaveValue('u2');
    });

    expect(
      screen.queryByRole('button', { name: 'Đánh dấu đã trả' }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên khoản chi'), 'Cà phê');
    await user.type(screen.getByLabelText('Số tiền VND'), '100000');
    await user.click(screen.getByRole('button', { name: 'Số tiền cụ thể' }));
    await user.type(screen.getByLabelText('Số tiền của Dũng'), '40000');
    await user.type(screen.getByLabelText('Số tiền của Quốc Bảo'), '50000');
    await user.click(
      screen.getByRole('button', { name: 'Ghi nhận khoản chi' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'chưa khớp tổng chi',
    );
  });

  it('allows setting trip budget, shows over-budget alert, and filters ledger by clicking category breakdown', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    let patchBody: Record<string, unknown> | null = null;
    let currentBudget: number | null = 500_000;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/trips/trip-1') && method === 'PATCH') {
        patchBody = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
        currentBudget = (patchBody.budgetMinor as number | null) ?? null;
        return Promise.resolve(
          jsonResponse({
            ...makeTrip('owner'),
            budgetMinor: currentBudget,
            version: 2,
          }),
        );
      }
      if (url.endsWith('/v1/trips/trip-1/members')) {
        return Promise.resolve(
          jsonResponse({
            members: [
              { userId: 'u1', name: 'Dũng', role: 'owner', isYou: true },
            ],
            invitationExpiresAt: null,
          }),
        );
      }
      if (url.endsWith('/v1/trips/trip-1/expenses') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            expenses: [
              {
                id: 'exp_1',
                tripId: 'trip-1',
                title: 'Homestay đồi thông',
                amountMinor: 500_000,
                currency: 'VND',
                category: 'lodging',
                paidBy: 'u1',
                paidByName: 'Dũng',
                splitType: 'equal',
                splits: [
                  {
                    userId: 'u1',
                    userName: 'Dũng',
                    amountMinor: 500_000,
                    share: null,
                  },
                ],
                expenseDate: '2026-12-18',
                note: null,
                version: 1,
                createdBy: 'u1',
                canEdit: true,
                createdAt: '2026-12-18T10:00:00.000Z',
                updatedAt: '2026-12-18T10:00:00.000Z',
              },
              {
                id: 'exp_2',
                tripId: 'trip-1',
                title: 'Bánh căn sáng',
                amountMinor: 100_000,
                currency: 'VND',
                category: 'food',
                paidBy: 'u1',
                paidByName: 'Dũng',
                splitType: 'equal',
                splits: [
                  {
                    userId: 'u1',
                    userName: 'Dũng',
                    amountMinor: 100_000,
                    share: null,
                  },
                ],
                expenseDate: '2026-12-18',
                note: null,
                version: 1,
                createdBy: 'u1',
                canEdit: true,
                createdAt: '2026-12-18T08:00:00.000Z',
                updatedAt: '2026-12-18T08:00:00.000Z',
              },
            ],
            settlements: [],
          }),
        );
      }
      if (url.endsWith('/v1/trips/trip-1/expenses/summary')) {
        return Promise.resolve(
          jsonResponse({
            currency: 'VND',
            totalSpentMinor: 600_000,
            budgetMinor: currentBudget,
            expenseCount: 2,
            settlementCount: 0,
            algorithm: 'dp-bitmask',
            categoryBreakdown: [
              {
                category: 'lodging',
                amountMinor: 500_000,
                count: 1,
                percentage: 83.3,
              },
              {
                category: 'food',
                amountMinor: 100_000,
                count: 1,
                percentage: 16.7,
              },
            ],
            balances: [],
            transfers: [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderExpenses('owner', 'u1');

    // Over-budget warning renders (600k / 500k = 120%)
    expect(await screen.findByTestId('budget-usage-percent')).toHaveTextContent(
      '120%',
    );
    expect(screen.getByTestId('budget-status-alert')).toHaveTextContent(
      'Vượt ngân sách',
    );

    // Click 'Ăn uống' row in breakdown chart -> filters ledger to only food expense
    await user.click(screen.getByRole('button', { name: /Ăn uống/ }));
    expect(screen.getByText('Bánh căn sáng')).toBeInTheDocument();
    expect(screen.queryByText('Homestay đồi thông')).not.toBeInTheDocument();

    // Update budget to 1,000,000 VND
    await user.click(screen.getByRole('button', { name: 'Đổi ngân sách' }));
    const budgetInput = screen.getByLabelText('Ngân sách chuyến đi (VND)');
    await user.clear(budgetInput);
    await user.type(budgetInput, '1000000');
    await user.click(screen.getByRole('button', { name: 'Lưu ngân sách' }));

    await waitFor(() => {
      expect(patchBody).toMatchObject({
        budgetMinor: 1_000_000,
        expectedVersion: 1,
      });
    });
  });
});
