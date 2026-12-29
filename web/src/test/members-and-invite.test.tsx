import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { InvitePage } from '../features/trips/invite-page';
import { MembersTab } from '../features/trips/members-tab';
import { setAccessToken } from '../lib/api-client';
import type { TripDetail } from '../types/api';

const makeTrip = (role: TripDetail['role']): TripDetail => ({
  id: 'trip-1',
  name: 'Phú Quốc 4 ngày',
  startDate: '2026-12-20',
  numberOfDays: 4,
  status: 'draft',
  version: 1,
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  role,
  memberCount: 2,
  note: null,
  startedAt: null,
  completedAt: null,
  days: [],
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const renderMembersTab = (role: TripDetail['role']) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider
        value={{
          user: { id: 'u1', email: 'owner@travelbag.app' },
          isLoading: false,
          login: vi.fn(),
          register: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={['/trips/trip-1']}>
          <Routes>
            <Route
              path="/trips/:tripId"
              element={<MembersTab trip={makeTrip(role)} />}
            />
            <Route path="/trips" element={<div>Trips list</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
};

describe('MembersTab and InvitePage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('allows owner to invite by email, change member role, and create a 7-day invite link', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const membersPayload = {
      members: [
        {
          userId: 'u1',
          name: 'Dũng',
          role: 'owner',
          joinedAt: '2026-12-17T00:00:00.000Z',
          isYou: true,
        },
        {
          userId: 'u2',
          name: 'Minh',
          role: 'member',
          joinedAt: '2026-12-17T01:00:00.000Z',
          isYou: false,
        },
      ],
      invitationExpiresAt: null,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url.endsWith('/v1/trips/trip-1/members') && method === 'GET') {
          return Promise.resolve(jsonResponse(membersPayload));
        }
        if (url.endsWith('/v1/trips/trip-1/members') && method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                userId: 'u3',
                name: 'An',
                role: 'editor',
                joinedAt: '2026-12-18T00:00:00.000Z',
                isYou: false,
              },
              201,
            ),
          );
        }
        if (url.endsWith('/v1/trips/trip-1/members/u2') && method === 'PATCH') {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (url.endsWith('/v1/trips/trip-1/invitation') && method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                token: 'tok_abc123',
                expiresAt: '2026-12-25T00:00:00.000Z',
              },
              201,
            ),
          );
        }
        return Promise.resolve(jsonResponse({}));
      });

    renderMembersTab('owner');

    expect(await screen.findByText('Minh')).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Email người được mời'),
      'an@travelbag.app',
    );
    await user.selectOptions(
      screen.getByLabelText('Chọn quyền cho thành viên mới'),
      'editor',
    );
    await user.click(screen.getByRole('button', { name: 'Mời' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/members'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ email: 'an@travelbag.app', role: 'editor' }),
        }),
      );
    });

    await user.selectOptions(
      screen.getByLabelText('Vai trò của Minh'),
      'editor',
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/members/u2'),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ role: 'editor' }),
        }),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Tạo link mời' }));

    const linkInput = await screen.findByLabelText('Liên kết mời');
    expect(linkInput).toHaveValue(
      `${window.location.origin}/invite/tok_abc123`,
    );
  });

  it('lets owner quick-invite accepted friends who are not yet members', async () => {
    setAccessToken('token');
    const user = userEvent.setup();

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url.endsWith('/v1/trips/trip-1/members') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              members: [
                { userId: 'u1', name: 'Dũng', role: 'owner', isYou: true },
                { userId: 'u2', name: 'Minh', role: 'member', isYou: false },
              ],
              invitationExpiresAt: null,
            }),
          );
        }
        if (url.endsWith('/v1/friends') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              friends: [
                {
                  userId: 'u2',
                  name: 'Minh',
                  avatarUrl: null,
                  status: 'friends',
                  revision: 'r1',
                },
                {
                  userId: 'u4',
                  name: 'Lan Anh',
                  avatarUrl: null,
                  status: 'friends',
                  revision: 'r2',
                },
              ],
              incoming: [],
              outgoing: [],
            }),
          );
        }
        if (
          url.endsWith('/v1/trips/trip-1/friend-invitations/u4') &&
          method === 'POST'
        ) {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        return Promise.resolve(jsonResponse({}));
      });

    renderMembersTab('owner');

    expect(await screen.findByText('Lan Anh')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mời bạn' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/trips/trip-1/friend-invitations/u4'),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    expect(await screen.findByText('Đã gửi lời mời')).toBeInTheDocument();
  });

  it('hides owner controls and shows leave trip button for non-owner members', async () => {
    setAccessToken('token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({
        members: [
          {
            userId: 'u1',
            name: 'Dũng',
            role: 'owner',
            joinedAt: '2026-12-17T00:00:00.000Z',
            isYou: false,
          },
          {
            userId: 'u2',
            name: 'Minh',
            role: 'member',
            joinedAt: '2026-12-17T01:00:00.000Z',
            isYou: true,
          },
        ],
        invitationExpiresAt: null,
      }),
    );

    renderMembersTab('member');

    expect(await screen.findByText('Minh')).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Email người được mời'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Tạo link mời' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Rời chuyến đi' }),
    ).toBeInTheDocument();
  });

  it('shows public invite preview and lets signed-in user join the trip', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/invitations/tok_join1') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            name: 'Phú Quốc 4 ngày',
            startDate: '2026-12-20',
            numberOfDays: 4,
            organizer: 'Dũng',
            expiresAt: '2026-12-25T00:00:00.000Z',
          }),
        );
      }
      if (url.endsWith('/v1/invitations/tok_join1/join') && method === 'POST') {
        return Promise.resolve(jsonResponse({ tripId: 'trip-1' }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <AuthContext.Provider
          value={{
            user: { id: 'u2', email: 'minh@travelbag.app' },
            isLoading: false,
            login: vi.fn(),
            register: vi.fn(),
            logout: vi.fn(),
          }}
        >
          <MemoryRouter initialEntries={['/invite/tok_join1']}>
            <Routes>
              <Route path="/invite/:token" element={<InvitePage />} />
              <Route
                path="/trips/:tripId"
                element={<div>Đã vào chuyến đi</div>}
              />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Phú Quốc 4 ngày')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Tham gia chuyến đi' }),
    );

    expect(await screen.findByText('Đã vào chuyến đi')).toBeInTheDocument();
  });
});
