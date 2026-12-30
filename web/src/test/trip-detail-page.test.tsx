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

vi.mock('../features/notifications/use-user-notifications-realtime', () => ({
  useUserNotificationsRealtime: () => undefined,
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
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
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

  it('finalizes a day to lock edits, shows paginated history, and restores a revision', async () => {
    setAccessToken('token');
    const baseTrip = makeTrip('owner');
    let restoreCalled = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/days/day-1/finalize') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ...baseTrip.days[0],
            version: 3,
            isFinalized: true,
            finalizedByName: 'Chủ chuyến đi',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/days/day-1/unfinalize') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            ...baseTrip.days[0],
            version: 4,
            isFinalized: false,
            finalizedByName: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/days/day-1/history?page=1')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'rev-2',
                tripId: 'trip-1',
                dayId: 'day-1',
                version: 2,
                action: 'place_added',
                actorId: 'u1',
                actorName: 'Dũng',
                summary: 'Thêm điểm "Hồ Xuân Hương"',
                details: null,
                placeCount: 1,
                createdAt: '2026-12-26T10:00:00.000Z',
              },
            ],
            page: 1,
            limit: 5,
            total: 6,
            totalPages: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/days/day-1/history?page=2')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 'rev-1',
                tripId: 'trip-1',
                dayId: 'day-1',
                version: 1,
                action: 'place_added',
                actorId: 'u1',
                actorName: 'Dũng',
                summary: 'Phiên bản ban đầu',
                details: null,
                placeCount: 0,
                createdAt: '2026-12-26T09:00:00.000Z',
              },
            ],
            page: 2,
            limit: 5,
            total: 6,
            totalPages: 2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (
        url.endsWith('/days/day-1/history/1/restore') &&
        init?.method === 'POST'
      ) {
        restoreCalled = true;
        return new Response(
          JSON.stringify({
            ...baseTrip.days[0],
            version: 5,
            isFinalized: false,
            places: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(baseTrip), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('Hồ Xuân Hương')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Chốt ngày' }));
    expect(await screen.findByTestId('day-finalized-badge')).toHaveTextContent(
      'Đã chốt',
    );
    expect(screen.queryByLabelText('Tìm địa điểm')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mở khoá' }));
    expect(await screen.findByLabelText('Tìm địa điểm')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Lịch sử' }));
    expect(await screen.findByTestId('day-history-panel')).toBeInTheDocument();
    expect(
      await screen.findByText('Thêm điểm "Hồ Xuân Hương"'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sau' }));
    expect(await screen.findByText('Phiên bản ban đầu')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Khôi phục' }));
    expect(restoreCalled).toBe(true);
  });

  it('paginates long day lists and large stop lists with a show-all toggle', async () => {
    setAccessToken('token');
    const longTrip = makeTrip('owner');
    longTrip.numberOfDays = 7;
    longTrip.days = Array.from({ length: 7 }, (_, dayIndex) => ({
      id: `day-${dayIndex + 1}`,
      tripId: 'trip-1',
      dayNumber: dayIndex + 1,
      date: `2026-12-${String(18 + dayIndex).padStart(2, '0')}`,
      version: 1,
      places:
        dayIndex === 0
          ? Array.from({ length: 7 }, (_, stopIndex) => ({
              ...longTrip.days[0].places[0],
              id: `stop-${stopIndex + 1}`,
              position: stopIndex,
              name: `Điểm dừng ${stopIndex + 1}`,
              startTime: null,
              endTime: null,
            }))
          : [],
    }));

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify(longTrip), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('Điểm dừng 1')).toBeInTheDocument();
    expect(screen.queryByText('Điểm dừng 6')).not.toBeInTheDocument();
    expect(screen.getByTestId('days-pagination')).toBeInTheDocument();
    expect(screen.getByTestId('places-pagination')).toHaveTextContent(
      'Hiển thị 1–5 / 7 điểm',
    );

    await user.click(screen.getByLabelText('Trang điểm dừng sau'));
    expect(await screen.findByText('Điểm dừng 6')).toBeInTheDocument();
    expect(screen.queryByText('Điểm dừng 1')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Xem tất cả' }));
    expect(screen.getByText('Điểm dừng 1')).toBeInTheDocument();
    expect(screen.getByText('Điểm dừng 7')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Trang ngày sau'));
    expect(screen.getByText('Ngày 6')).toBeInTheDocument();
    expect(screen.getByText('Ngày 7')).toBeInTheDocument();
  });

  it('supports proposal submission, group voting, and owner approval when requireApproval is enabled', async () => {
    setAccessToken('token');
    const approvalTrip = { ...makeTrip('owner'), requireApproval: true };
    let votedValue: string | null = null;
    let approved = false;

    const pendingProposal = {
      id: 'cr_1',
      tripId: 'trip-1',
      dayId: 'day-1',
      dayNumber: 1,
      proposerId: 'u2',
      proposerName: 'Minh',
      action: 'place_added',
      summary: 'Đề xuất thêm "Quán bánh căn" (10:00–11:00)',
      reason: 'Quán ngon',
      payload: { name: 'Quán bánh căn', startTime: '10:00', endTime: '11:00' },
      baseVersion: 2,
      status: 'pending',
      upVotes: 1,
      downVotes: 0,
      totalVotes: 1,
      approvalPercent: 100,
      myVote: null,
      votes: [{ userId: 'u2', userName: 'Minh', value: 'up' }],
      canApprove: true,
      canCancel: true,
      reviewedByName: null,
      reviewNote: null,
      reviewedAt: null,
      createdAt: '2026-12-28T01:00:00.000Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (
        url.includes('/days/day-1/proposals/cr_1/vote') &&
        init?.method === 'PUT'
      ) {
        const body = JSON.parse(String(init.body ?? '{}')) as {
          value: string | null;
        };
        votedValue = body.value;
        return new Response(
          JSON.stringify({
            ...pendingProposal,
            upVotes: 2,
            totalVotes: 2,
            myVote: 'up',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (
        url.includes('/days/day-1/proposals/cr_1/approve') &&
        init?.method === 'POST'
      ) {
        approved = true;
        return new Response(
          JSON.stringify({
            proposal: {
              ...pendingProposal,
              status: 'approved',
              canApprove: false,
            },
            day: {
              ...approvalTrip.days[0],
              version: 3,
              places: [
                ...approvalTrip.days[0].places,
                {
                  ...approvalTrip.days[0].places[0],
                  id: 'stop-2',
                  position: 1,
                  name: 'Quán bánh căn',
                  startTime: '10:00',
                  endTime: '11:00',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/days/day-1/proposals')) {
        return new Response(JSON.stringify(approved ? [] : [pendingProposal]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(approvalTrip), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('Chế độ duyệt: Bật')).toBeInTheDocument();
    const proposalsBtn = await screen.findByRole('button', {
      name: 'Đề xuất (1)',
    });
    await user.click(proposalsBtn);

    expect(
      await screen.findByText('Đề xuất thêm "Quán bánh căn" (10:00–11:00)'),
    ).toBeInTheDocument();
    expect(screen.getByText(/100% đồng ý/)).toBeInTheDocument();

    await user.click(screen.getByLabelText('Đồng ý đề xuất cr_1'));
    expect(votedValue).toBe('up');

    await user.click(screen.getByRole('button', { name: 'Duyệt' }));
    expect(approved).toBe(true);
    expect(await screen.findByText('Quán bánh căn')).toBeInTheDocument();
  });

  it('closes EditTripModal on Escape, restores trigger focus, and labels the stop editor close button', async () => {
    setAccessToken('token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify(makeTrip('owner')), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    const user = userEvent.setup();
    renderDetail();

    expect(await screen.findByText('Hồ Xuân Hương')).toBeInTheDocument();

    const editTripButton = screen.getByRole('button', { name: 'Chỉnh sửa' });
    await user.click(editTripButton);

    const dialog = await screen.findByRole('dialog', {
      name: 'Chỉnh sửa chuyến đi',
    });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(editTripButton).toHaveFocus();

    await user.click(screen.getByLabelText('Sửa Hồ Xuân Hương'));
    const closeStopEditorButton = screen.getByRole('button', {
      name: 'Đóng chỉnh sửa điểm dừng',
    });
    expect(closeStopEditorButton).toBeInTheDocument();
    await user.click(closeStopEditorButton);
    expect(
      screen.queryByRole('button', { name: 'Đóng chỉnh sửa điểm dừng' }),
    ).not.toBeInTheDocument();

    const mobileToggle = screen.getByTestId('mobile-itinerary-view-toggle');
    expect(mobileToggle).toBeInTheDocument();
    const mapBtn = screen.getByRole('button', { name: 'Bản đồ' });
    const listBtn = screen.getByRole('button', { name: 'Lịch trình' });
    expect(listBtn).toHaveAttribute('aria-pressed', 'true');
    await user.click(mapBtn);
    expect(mapBtn).toHaveAttribute('aria-pressed', 'true');
    expect(listBtn).toHaveAttribute('aria-pressed', 'false');
  });
});
