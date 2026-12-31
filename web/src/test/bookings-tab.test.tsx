import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../features/auth/auth-store';
import { BookingsTab } from '../features/trips/bookings-tab';
import { setAccessToken } from '../lib/api-client';
import type { TripBooking, TripDetail } from '../types/api';

const makeTrip = (role: TripDetail['role']): TripDetail => ({
  id: 'trip-1',
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-20',
  numberOfDays: 3,
  status: 'active',
  version: 1,
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  role,
  memberCount: 3,
  note: null,
  startedAt: '2026-12-20T00:00:00.000Z',
  completedAt: null,
  days: [],
});

const SAMPLE_BOOKINGS: TripBooking[] = [
  {
    id: 'bkg_flight_1',
    tripId: 'trip-1',
    type: 'flight',
    status: 'confirmed',
    title: 'Vietnam Airlines VN214',
    providerName: 'Vietnam Airlines',
    confirmationCode: '8K9P2L',
    startDate: '2026-12-20',
    startTime: '08:30',
    endDate: '2026-12-20',
    endTime: '10:30',
    location: 'Nội Bài T1',
    referenceUrl: 'https://www.vietnamairlines.com',
    note: 'Hành lý ký gửi 23 kg',
    attachments: [
      {
        id: 'att_1',
        fileName: 'qr-boarding-pass.png',
        contentType: 'image/png',
        sizeBytes: 184_320,
        uploadedBy: 'u1',
        uploadedAt: '2026-12-19T00:00:00.000Z',
      },
    ],
    version: 1,
    createdBy: 'u1',
    createdByName: 'Dũng',
    canEdit: false,
    createdAt: '2026-12-19T00:00:00.000Z',
    updatedAt: '2026-12-19T00:00:00.000Z',
  },
  {
    id: 'bkg_hotel_1',
    tripId: 'trip-1',
    type: 'hotel',
    status: 'confirmed',
    title: 'Ana Mandara Villas',
    providerName: 'Agoda',
    confirmationCode: 'HTL9901',
    startDate: '2026-12-20',
    startTime: '14:00',
    endDate: '2026-12-22',
    endTime: '12:00',
    location: 'Lê Lai, Đà Lạt',
    referenceUrl: null,
    note: null,
    attachments: [],
    version: 1,
    createdBy: 'u2',
    createdByName: 'Quốc Bảo',
    canEdit: true,
    createdAt: '2026-12-19T01:00:00.000Z',
    updatedAt: '2026-12-19T01:00:00.000Z',
  },
];

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const renderBookings = (role: TripDetail['role'], userId: string) => {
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
        <BookingsTab trip={makeTrip(role)} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
};

describe('BookingsTab', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('lists bookings, masks PNR by default with reveal toggle, copies confirmation code, and previews decrypted image attachment', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const createObjectURL = vi.fn(() => 'blob:mock-ticket-preview');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURL,
      configurable: true,
      writable: true,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/v1/trips/trip-1/bookings')) {
        return Promise.resolve(jsonResponse(SAMPLE_BOOKINGS));
      }
      if (url.endsWith('/attachments/att_1/content')) {
        return Promise.resolve(
          new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          }),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderBookings('member', 'u2');

    expect(
      await screen.findByText('Vietnam Airlines VN214'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ana Mandara Villas')).toBeInTheDocument();

    // 1-A: member cannot edit u1's flight, CAN edit own hotel booking
    expect(
      screen.queryByLabelText('Sửa Vietnam Airlines VN214'),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Sửa Ana Mandara Villas')).toBeInTheDocument();

    // PNR is masked by default, revealed on eye toggle
    const codeSpans = screen.getAllByTestId('booking-confirmation-code');
    expect(codeSpans[0]).toHaveTextContent('••••2L');
    await user.click(
      screen.getByLabelText('Hiện mã đặt chỗ của Vietnam Airlines VN214'),
    );
    expect(codeSpans[0]).toHaveTextContent('8K9P2L');

    // 1-tap Copy confirmation code copies full unmasked PNR
    await user.click(
      screen.getByLabelText('Sao chép mã đặt chỗ của Vietnam Airlines VN214'),
    );
    expect(writeText).toHaveBeenCalledWith('8K9P2L');

    // Open image attachment via authenticated /content blob endpoint and close on Escape
    await user.click(
      screen.getByRole('button', { name: /qr-boarding-pass\.png/ }),
    );
    expect(
      await screen.findByRole('dialog', {
        name: 'Xem tệp vé qr-boarding-pass.png',
      }),
    ).toBeInTheDocument();
    expect(createObjectURL).toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-ticket-preview');
  });

  it('creates a private booking with uppercase confirmation code', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    let createdPayload: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      if (url.endsWith('/v1/trips/trip-1/bookings') && method === 'GET') {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/v1/trips/trip-1/bookings') && method === 'POST') {
        createdPayload = JSON.parse(String(init?.body ?? '{}')) as Record<
          string,
          unknown
        >;
        return Promise.resolve(
          jsonResponse(
            {
              ...SAMPLE_BOOKINGS[0],
              id: 'bkg_new',
              visibility: String(createdPayload.visibility ?? 'group'),
              title: String(createdPayload.title ?? ''),
              confirmationCode: String(createdPayload.confirmationCode ?? ''),
              canEdit: true,
            },
            201,
          ),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderBookings('owner', 'u1');

    await user.click(
      await screen.findByRole('button', { name: 'Thêm vé / đặt chỗ' }),
    );
    await user.type(
      screen.getByLabelText('Tên vé / Đặt chỗ *'),
      'VietJet VJ401',
    );
    await user.type(screen.getByLabelText('Mã đặt chỗ (PNR)'), 'ab12cd');
    await user.selectOptions(screen.getByLabelText('Quyền xem'), 'private');
    await user.click(screen.getByRole('button', { name: 'Lưu vào kho vé' }));

    await waitFor(() => {
      expect(createdPayload).toMatchObject({
        type: 'flight',
        visibility: 'private',
        title: 'VietJet VJ401',
        confirmationCode: 'AB12CD',
      });
    });
  });
});
