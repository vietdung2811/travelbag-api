import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/toast-provider';
import { AuthContext } from '../features/auth/auth-store';
import { FriendsPage } from '../features/friends/friends-page';
import { setAccessToken } from '../lib/api-client';
import type { FriendsListResponse, FriendTripInvitation } from '../types/api';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const renderFriendsPage = (initialPath = '/friends') => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AuthContext.Provider
          value={{
            user: { id: 'u1', email: 'owner@travelbag.app' },
            isLoading: false,
            login: vi.fn(),
            register: vi.fn(),
            logout: vi.fn(),
          }}
        >
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route path="/friends" element={<FriendsPage />} />
              <Route
                path="/trips/:tripId"
                element={<div data-testid="joined-trip">Trip detail</div>}
              />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

describe('FriendsPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('searches by email, sends friend request, accepts incoming request, and views public profile', async () => {
    setAccessToken('token');
    const user = userEvent.setup();

    let state: FriendsListResponse = {
      friends: [
        {
          userId: 'u-friend',
          name: 'Lan Anh',
          avatarUrl: null,
          status: 'friends',
          revision: 'rev-f1',
        },
      ],
      incoming: [
        {
          userId: 'u-in',
          name: 'Minh Khôi',
          avatarUrl: null,
          status: 'incoming',
          revision: 'rev-in1',
        },
      ],
      outgoing: [],
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url.endsWith('/v1/friends') && method === 'GET') {
          return Promise.resolve(jsonResponse(state));
        }
        if (url.includes('/v1/friends/search?email=') && method === 'GET') {
          return Promise.resolve(
            jsonResponse([
              {
                userId: 'u-new',
                name: 'Hoàng Nam',
                avatarUrl: null,
                status: 'none',
                revision: null,
              },
            ]),
          );
        }
        if (url.endsWith('/v1/friends/u-new') && method === 'POST') {
          const created = {
            userId: 'u-new',
            name: 'Hoàng Nam',
            avatarUrl: null,
            status: 'outgoing' as const,
            revision: 'rev-out1',
          };
          state = { ...state, outgoing: [created] };
          return Promise.resolve(jsonResponse(created));
        }
        if (url.endsWith('/v1/friends/u-in/accept') && method === 'POST') {
          const accepted = {
            userId: 'u-in',
            name: 'Minh Khôi',
            avatarUrl: null,
            status: 'friends' as const,
            revision: 'rev-in2',
          };
          state = {
            ...state,
            incoming: [],
            friends: [...state.friends, accepted],
          };
          return Promise.resolve(jsonResponse(accepted));
        }
        if (url.endsWith('/v1/profiles/u-friend') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              userId: 'u-friend',
              displayName: 'Lan Anh',
              bio: 'Mê chụp ảnh hoàng hôn',
              hometown: null,
              avatarUrl: null,
              isYou: false,
              hometownRequiresGoogleAttribution: false,
              isBlocked: false,
            }),
          );
        }
        if (url.endsWith('/v1/trip-invitations')) {
          return Promise.resolve(jsonResponse([]));
        }
        if (url.endsWith('/v1/profile')) {
          return Promise.resolve(
            jsonResponse({ displayName: 'Dũng', avatarUrl: null }),
          );
        }
        if (url.endsWith('/v1/notifications/unread-count')) {
          return Promise.resolve(jsonResponse({ unreadCount: 0 }));
        }
        return Promise.resolve(jsonResponse({}));
      });

    renderFriendsPage();

    expect(await screen.findByText('Lan Anh')).toBeInTheDocument();

    // Open public profile modal and close with Escape
    await user.click(screen.getByText('Lan Anh'));
    expect(
      await screen.findByText('Mê chụp ảnh hoàng hôn'),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Search by email and send friend request
    await user.type(
      screen.getByLabelText('Tìm bạn theo email'),
      'nam@travelbag.app',
    );
    await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }));

    expect(await screen.findByText('Hoàng Nam')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Kết bạn' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/friends/u-new'),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Switch to requests tab and accept incoming request
    await user.click(screen.getByRole('tab', { name: /Lời mời kết bạn/ }));
    expect(await screen.findByText('Minh Khôi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chấp nhận' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/v1/friends/u-in/accept'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ revision: 'rev-in1' }),
        }),
      );
    });
  });

  it('opens trip invitations tab from query param and joins trip on accept', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const invitations: FriendTripInvitation[] = [
      {
        id: 'inv-1',
        tripId: 'trip-99',
        tripName: 'Phú Quốc 4 ngày',
        organizer: 'Lan Anh',
        startDate: '2026-12-20',
        numberOfDays: 4,
        expiresAt: '2026-12-27T00:00:00.000Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/friends')) {
        return Promise.resolve(
          jsonResponse({ friends: [], incoming: [], outgoing: [] }),
        );
      }
      if (url.endsWith('/v1/trip-invitations') && method === 'GET') {
        return Promise.resolve(jsonResponse(invitations));
      }
      if (
        url.endsWith('/v1/trip-invitations/inv-1/accept') &&
        method === 'POST'
      ) {
        return Promise.resolve(jsonResponse({ tripId: 'trip-99' }));
      }
      if (url.endsWith('/v1/profile')) {
        return Promise.resolve(
          jsonResponse({ displayName: 'Dũng', avatarUrl: null }),
        );
      }
      if (url.endsWith('/v1/notifications/unread-count')) {
        return Promise.resolve(jsonResponse({ unreadCount: 0 }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderFriendsPage('/friends?tab=invitations');

    expect(await screen.findByText('Phú Quốc 4 ngày')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tham gia' }));

    expect(await screen.findByTestId('joined-trip')).toBeInTheDocument();
  });
});
