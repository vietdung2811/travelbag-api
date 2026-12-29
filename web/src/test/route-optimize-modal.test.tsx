import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RouteOptimizeModal } from '../features/trips/route-optimize-modal';
import type { TripPlace } from '../types/api';

const makePlace = (
  id: string,
  name: string,
  latitude: number,
  longitude: number,
  startTime: string | null = null,
): TripPlace => ({
  id,
  dayId: 'day-1',
  position: 0,
  name,
  note: null,
  provider: 'manual',
  providerPlaceId: null,
  placeId: null,
  address: null,
  latitude,
  longitude,
  photo: null,
  startTime,
  endTime: null,
  activity: null,
  createdAt: '2026-12-20T00:00:00.000Z',
  updatedAt: '2026-12-20T00:00:00.000Z',
});

describe('RouteOptimizeModal', () => {
  it('shows before/after distance savings and applies optimized order', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const onClose = vi.fn();

    const places = [
      makePlace('p1', 'Quảng trường Lâm Viên', 11.9404, 108.4583),
      makePlace('p3', 'Đồi chè Cầu Đất', 11.8256, 108.5625),
      makePlace('p2', 'Chùa Linh Phước', 11.9061, 108.5008),
    ];

    render(
      <RouteOptimizeModal
        open
        dayNumber={1}
        places={places}
        mode="motorbike"
        isProposalMode={false}
        applying={false}
        onApply={onApply}
        onClose={onClose}
      />,
    );

    expect(screen.getByTestId('route-optimize-comparison')).toHaveTextContent(
      /Tiết kiệm/,
    );

    await user.click(
      screen.getByRole('button', { name: 'Áp dụng thứ tự mới' }),
    );
    expect(onApply).toHaveBeenCalledWith(['p1', 'p2', 'p3']);
  });

  it('supports proposal button label and closes on Escape', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const onClose = vi.fn();

    const places = [
      makePlace('p1', 'Điểm A', 11.9, 108.4, '08:00'),
      makePlace('p3', 'Điểm C', 11.99, 108.49, '10:00'),
      makePlace('p2', 'Điểm B', 11.92, 108.42, '14:00'),
    ];

    render(
      <RouteOptimizeModal
        open
        dayNumber={2}
        places={places}
        mode="car"
        isProposalMode
        applying={false}
        onApply={onApply}
        onClose={onClose}
      />,
    );

    // With preserveTimedOrder checked by default, all stops are timed -> already optimal
    expect(
      screen.getByRole('button', { name: 'Gửi đề xuất thứ tự mới' }),
    ).toBeDisabled();

    // Unchecking allows full distance optimization and enables submit
    await user.click(
      screen.getByRole('checkbox', {
        name: /Giữ nguyên thứ tự các điểm đã đặt giờ cố định/,
      }),
    );
    expect(
      screen.getByText(/Một số điểm đã đặt giờ bị đổi thứ tự/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Gửi đề xuất thứ tự mới' }),
    ).toBeEnabled();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
