import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { TripsPage } from '../features/trips/trips-page';
import { setAccessToken } from '../lib/api-client';
import type { TripSummary } from '../types/api';

vi.mock('../features/notifications/use-user-notifications-realtime', () => ({
  useUserNotificationsRealtime: () => undefined,
}));

const SAMPLE_SUMMARIES: TripSummary[] = [
  {
    id: 'trip-draft',
    name: 'Đà Lạt 3 ngày',
    startDate: '2026-12-18',
    numberOfDays: 3,
    status: 'draft',
    role: 'owner',
    memberCount: 4,
    stopCount: 5,
    previewPlaceNames: ['Hồ Xuân Hương', 'Đồi chè Cầu Đất'],
    previewHasGoogleAttribution: false,
    coverPhotoUrl: 'https://cdn.example.com/dalat-cover.jpg',
    startedAt: null,
    completedAt: null,
  },
  {
    id: 'trip-active',
    name: 'Phú Quốc cuối tuần',
    startDate: '2026-12-28',
    numberOfDays: 2,
    status: 'active',
    role: 'editor',
    memberCount: 3,
    stopCount: 2,
    previewPlaceNames: ['Bãi Sao'],
    previewHasGoogleAttribution: false,
    startedAt: '2026-12-28T00:00:00.000Z',
    completedAt: null,
  },
];

const renderTripsPage = () => {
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
        <MemoryRouter initialEntries={['/trips']}>
          <Routes>
            <Route path="/trips" element={<TripsPage />} />
            <Route
              path="/trips/:tripId"
              element={<div data-testid="trip-detail-route">Trip detail</div>}
            />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
};

describe('TripsPage & CreateTripModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('filters trip summaries by status tab and shows empty state for unused status', async () => {
    setAccessToken('token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/notifications/unread-count')) {
        return new Response(JSON.stringify({ unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(SAMPLE_SUMMARIES), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderTripsPage();

    expect(await screen.findByText('Đà Lạt 3 ngày')).toBeInTheDocument();
    expect(screen.getByText('Phú Quốc cuối tuần')).toBeInTheDocument();
    expect(screen.getByTestId('trip-cover-trip-draft')).toHaveAttribute(
      'src',
      'https://cdn.example.com/dalat-cover.jpg',
    );
    expect(
      screen.queryByTestId('trip-cover-trip-active'),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Đang diễn ra' }));
    expect(screen.queryByText('Đà Lạt 3 ngày')).not.toBeInTheDocument();
    expect(screen.getByText('Phú Quốc cuối tuần')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Đã hoàn thành' }));
    expect(screen.getByText('Chưa có chuyến đi nào')).toBeInTheDocument();
  });

  it('traps focus in CreateTripModal, closes on Escape restoring focus, and creates a trip with requireApproval', async () => {
    setAccessToken('token');
    let createdPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/v1/notifications/unread-count')) {
        return new Response(JSON.stringify({ unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/v1/trips') && init?.method === 'POST') {
        createdPayload = JSON.parse(String(init.body ?? '{}')) as Record<
          string,
          unknown
        >;
        return new Response(
          JSON.stringify({
            id: 'trip-new',
            name: createdPayload.name,
            startDate: createdPayload.startDate,
            numberOfDays: createdPayload.numberOfDays,
            status: 'draft',
            version: 1,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(SAMPLE_SUMMARIES), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderTripsPage();

    expect(await screen.findByText('Đà Lạt 3 ngày')).toBeInTheDocument();

    const openBtn = screen.getByRole('button', { name: 'Tạo chuyến đi' });
    await user.click(openBtn);

    const dialog = await screen.findByRole('dialog', {
      name: 'Tạo chuyến đi mới',
    });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(openBtn).toHaveFocus();

    await user.click(openBtn);
    await user.type(screen.getByLabelText('Tên chuyến đi'), 'Nha Trang 4 ngày');
    await user.type(
      screen.getByLabelText('Ghi chú chung (tuỳ chọn)'),
      'Đi tàu hoả tối thứ 6',
    );
    expect(screen.getByRole('checkbox')).toBeChecked();

    await user.click(
      screen
        .getAllByRole('button', { name: 'Tạo chuyến đi' })
        .find((el) => el.getAttribute('type') === 'submit')!,
    );

    expect(await screen.findByTestId('trip-detail-route')).toBeInTheDocument();
    expect(createdPayload).toMatchObject({
      name: 'Nha Trang 4 ngày',
      note: 'Đi tàu hoả tối thứ 6',
      requireApproval: true,
    });
  });

  it('shows an error state with retry action when fetching trip summaries fails', async () => {
    setAccessToken('token');
    let attempts = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/v1/notifications/unread-count')) {
        return new Response(JSON.stringify({ unreadCount: 0 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/v1/trips/summaries')) {
        attempts += 1;
        if (attempts === 1) {
          return new Response(JSON.stringify({ message: 'Server error' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify(SAMPLE_SUMMARIES), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/v1/friends')) {
        return new Response(
          JSON.stringify({ friends: [], incoming: [], outgoing: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/v1/trip-invitations')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ displayName: 'Dũng', avatarUrl: null }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const user = userEvent.setup();
    renderTripsPage();

    expect(
      await screen.findByText('Không tải được danh sách chuyến đi'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thử tải lại' }));
    expect(await screen.findByText('Đà Lạt 3 ngày')).toBeInTheDocument();
  });
});
