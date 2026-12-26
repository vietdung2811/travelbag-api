import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { TripDetailPage } from '../features/trips/trip-detail-page';
import { setAccessToken } from '../lib/api-client';
import type { TripDetail } from '../types/api';

vi.mock('../features/trips/itinerary-map', () => ({
  ItineraryMap: ({
    stops,
  }: {
    stops: Array<{ place: { id: string; name: string | null } }>;
  }) => <div data-testid="mock-map">Map stops: {stops.length}</div>,
}));

vi.mock('../features/trips/use-trip-realtime', () => ({
  useTripRealtime: () => ({
    connected: true,
    onlineUsers: [{ userId: 'u1', name: 'Dũng' }],
  }),
}));

const makeTrip = (role: TripDetail['role']): TripDetail => ({
  id: 'trip-1',
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-18',
  numberOfDays: 2,
  status: 'draft',
  version: 1,
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  role,
  memberCount: 3,
  note: null,
  startedAt: null,
  completedAt: null,
  days: [
    {
      id: 'day-1',
      tripId: 'trip-1',
      dayNumber: 1,
      date: '2026-12-18',
      version: 2,
      places: [
        {
          id: 'stop-1',
          dayId: 'day-1',
          position: 0,
          name: 'Hồ Xuân Hương',
          note: null,
          provider: 'google',
          providerPlaceId: 'ChIJ-1',
          placeId: null,
          address: 'Đà Lạt',
          latitude: 11.9404,
          longitude: 108.4583,
          photo: null,
          startTime: '09:00',
          endTime: '10:30',
          activity: 'sightseeing',
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
        },
      ],
    },
    {
      id: 'day-2',
      tripId: 'trip-1',
      dayNumber: 2,
      date: '2026-12-19',
      version: 1,
      places: [],
    },
  ],
});

const renderDetail = () => {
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
            <Route path="/trips/:tripId" element={<TripDetailPage />} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
};

describe('TripDetailPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('hides itinerary edit controls and drag handles for member (viewer) role', async () => {
    setAccessToken('token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(makeTrip('member')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderDetail();

    expect(await screen.findByText('Hồ Xuân Hương')).toBeInTheDocument();
    expect(screen.getByText('Chế độ chỉ xem lịch trình')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tìm địa điểm')).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Kéo thả đổi vị trí/),
    ).not.toBeInTheDocument();
  });

  it('shows a 409 conflict banner with reload action when another member updated the day', async () => {
    setAccessToken('token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'DELETE') {
        return new Response(
          JSON.stringify({
            code: 'ITINERARY_VERSION_CONFLICT',
            message: 'The day was modified by another client.',
            currentVersion: 5,
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeTrip('editor')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('Hồ Xuân Hương')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Kéo thả đổi vị trí Hồ Xuân Hương'),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText('Xoá Hồ Xuân Hương'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Lịch trình vừa được thành viên khác cập nhật (phiên bản hiện tại v5)',
    );
    expect(
      screen.getByRole('button', { name: 'Tải bản mới nhất' }),
    ).toBeInTheDocument();
  });

  it('lets owner edit trip name and note with expectedVersion', async () => {
    setAccessToken('token');
    let patchBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'PATCH') {
        patchBody = JSON.parse(String(init.body ?? '{}')) as Record<
          string,
          unknown
        >;
        return new Response(
          JSON.stringify({
            ...makeTrip('owner'),
            name: 'Đà Lạt 4 ngày',
            note: 'Đi tối thứ 5',
            version: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(makeTrip('owner')), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('Đà Lạt 3 ngày')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));

    const nameInput = screen.getByLabelText('Tên chuyến đi');
    await user.clear(nameInput);
    await user.type(nameInput, 'Đà Lạt 4 ngày');
    await user.type(screen.getByLabelText('Ghi chú chung'), 'Đi tối thứ 5');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    expect(await screen.findByText('Đà Lạt 4 ngày')).toBeInTheDocument();
    expect(patchBody).toMatchObject({
      name: 'Đà Lạt 4 ngày',
      note: 'Đi tối thứ 5',
      expectedVersion: 1,
    });
  });

  it('shows time-order warning and allows one-click chronological sorting', async () => {
    setAccessToken('token');
    let reorderPayload: Record<string, unknown> | null = null;

    const unorderedTrip = makeTrip('owner');
    unorderedTrip.days[0].places = [
      {
        ...unorderedTrip.days[0].places[0],
        id: 'stop-afternoon',
        position: 0,
        name: 'Đồi chè Cầu Đất',
        startTime: '14:00',
        endTime: '16:00',
      },
      {
        ...unorderedTrip.days[0].places[0],
        id: 'stop-morning',
        position: 1,
        name: 'Bánh căn Tăng Bạt Hổ',
        startTime: '08:00',
        endTime: '09:00',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/places/order') && init?.method === 'POST') {
        reorderPayload = JSON.parse(String(init.body ?? '{}')) as Record<
          string,
          unknown
        >;
        return new Response(
          JSON.stringify({
            ...unorderedTrip.days[0],
            version: 3,
            places: [
              { ...unorderedTrip.days[0].places[1], position: 0 },
              { ...unorderedTrip.days[0].places[0], position: 1 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(unorderedTrip), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByTestId('time-warning')).toHaveTextContent(
      'Giờ bắt đầu sớm hơn điểm #1 (14:00).',
    );

    await user.click(screen.getByRole('button', { name: 'Sắp xếp theo giờ' }));

    expect(reorderPayload).toEqual({
      placeIds: ['stop-morning', 'stop-afternoon'],
      expectedVersion: 2,
    });
  });
});
