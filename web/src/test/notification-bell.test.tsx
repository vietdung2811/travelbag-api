import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/toast-provider';
import { AuthContext } from '../features/auth/auth-store';
import { NotificationBell } from '../features/notifications/notification-bell';
import { setAccessToken } from '../lib/api-client';
import * as realtimeClient from '../lib/realtime-client';

const createMockSocket = () => {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  return {
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      const set = listeners.get(event) ?? new Set();
      set.add(handler);
      listeners.set(event, set);
    }),
    off: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      listeners.get(event)?.delete(handler);
    }),
    disconnect: vi.fn(),
    trigger(event: string, payload: unknown) {
      for (const handler of listeners.get(event) ?? []) {
        handler(payload);
      }
    },
  };
};

const FriendsLocationEcho = () => {
  const location = useLocation();
  return (
    <div data-testid="friends-target">
      {location.pathname}
      {location.search}
    </div>
  );
};

const renderBell = () => {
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
          <MemoryRouter initialEntries={['/trips']}>
            <Routes>
              <Route path="/trips" element={<NotificationBell />} />
              <Route
                path="/trips/:tripId"
                element={<div data-testid="trip-target">Trip page</div>}
              />
              <Route path="/friends" element={<FriendsLocationEcho />} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

describe('NotificationBell', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('displays unread badge, lists notifications, marks read on click, and marks all read', async () => {
    setAccessToken('valid-token');
    const mockSocket = createMockSocket();
    vi.spyOn(realtimeClient, 'createRealtimeSocket').mockReturnValue(
      mockSocket as unknown as ReturnType<
        typeof realtimeClient.createRealtimeSocket
      >,
    );

    let markAllCalled = false;
    let markOneId: string | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/notifications/unread-count')) {
        return new Response(
          JSON.stringify({ unreadCount: markAllCalled ? 0 : 2 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (
        url.endsWith('/v1/notifications/read-all') &&
        init?.method === 'PUT'
      ) {
        markAllCalled = true;
        return new Response(
          JSON.stringify({ updatedCount: 2, unreadCount: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/v1/notifications/n1/read') && init?.method === 'PUT') {
        markOneId = 'n1';
        return new Response(JSON.stringify({ id: 'n1', isRead: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/notifications')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'n1',
                kind: 'itinerary_day_finalized',
                actorName: 'Minh',
                title: 'Đà Lạt — Ngày 1',
                createdAt: '2026-12-26T10:00:00.000Z',
                isRead: false,
                postId: null,
                tripId: 'trip-1',
                available: true,
                message: 'Minh finalized the itinerary',
              },
              {
                id: 'n2',
                kind: 'trip_expense_added',
                actorName: 'An',
                title: 'Lẩu gà lá é',
                createdAt: '2026-12-26T09:00:00.000Z',
                isRead: false,
                postId: null,
                tripId: 'trip-1',
                available: true,
                message: 'An added expense',
              },
            ],
            nextCursor: null,
            unreadCount: markAllCalled ? 0 : 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderBell();

    expect(await screen.findByTestId('notification-badge')).toHaveTextContent(
      '2',
    );

    // Realtime push shows a toast immediately
    act(() => {
      mockSocket.trigger('notification:new', {
        kind: 'trip_photo_added',
        tripId: 'trip-1',
        postId: null,
        title: 'Hoàng hôn Đà Lạt',
        actorName: 'Lan',
      });
    });

    expect(await screen.findByTestId('toast-item')).toHaveTextContent(
      'Lan đã tải ảnh mới lên "Hoàng hôn Đà Lạt"',
    );

    // Open dropdown and mark all read
    await user.click(screen.getByRole('button', { name: 'Thông báo' }));
    expect(
      await screen.findByText('Minh đã chốt lịch trình "Đà Lạt — Ngày 1"'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đọc tất cả' }));
    await waitFor(() => {
      expect(markAllCalled).toBe(true);
    });

    // Click an unread item marks it read and navigates to the trip
    await user.click(
      screen.getByText('Minh đã chốt lịch trình "Đà Lạt — Ngày 1"'),
    );
    expect(await screen.findByTestId('trip-target')).toBeInTheDocument();
    expect(markOneId).toBe('n1');
  });

  it('routes trip_invitation notifications to /friends?tab=invitations instead of /trips/:id', async () => {
    setAccessToken('valid-token');
    const mockSocket = createMockSocket();
    vi.spyOn(realtimeClient, 'createRealtimeSocket').mockReturnValue(
      mockSocket as unknown as ReturnType<
        typeof realtimeClient.createRealtimeSocket
      >,
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/v1/notifications/unread-count')) {
        return new Response(JSON.stringify({ unreadCount: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/notifications')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'n-inv',
                kind: 'trip_invitation',
                actorName: 'Lan',
                title: 'Hà Giang 3 ngày',
                createdAt: '2026-12-26T10:00:00.000Z',
                isRead: false,
                postId: null,
                tripId: 'trip-hagiang',
                available: true,
                message: 'Lan invited you',
              },
            ],
            nextCursor: null,
            unreadCount: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/v1/notifications/n-inv/read')) {
        return new Response(JSON.stringify({ id: 'n-inv', isRead: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    const user = userEvent.setup();
    renderBell();

    await user.click(screen.getByRole('button', { name: 'Thông báo' }));
    await user.click(
      await screen.findByText(
        'Lan đã mời bạn tham gia chuyến đi "Hà Giang 3 ngày"',
      ),
    );

    expect(await screen.findByTestId('friends-target')).toHaveTextContent(
      '/friends?tab=invitations',
    );
  });

  it('silently refreshes unread badge on notification:retracted without showing a toast', async () => {
    setAccessToken('valid-token');
    const mockSocket = createMockSocket();
    vi.spyOn(realtimeClient, 'createRealtimeSocket').mockReturnValue(
      mockSocket as unknown as ReturnType<
        typeof realtimeClient.createRealtimeSocket
      >,
    );

    let unreadCount = 2;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/v1/notifications/unread-count')) {
        return new Response(JSON.stringify({ unreadCount }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(null, { status: 404 });
    });

    renderBell();

    expect(await screen.findByTestId('notification-badge')).toHaveTextContent(
      '2',
    );

    unreadCount = 1;
    act(() => {
      mockSocket.trigger('notification:retracted', {
        kind: 'change_request_created',
        tripId: 'trip-1',
        postId: null,
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('notification-badge')).toHaveTextContent('1');
    });
    expect(screen.queryByTestId('toast-item')).not.toBeInTheDocument();
  });
});
