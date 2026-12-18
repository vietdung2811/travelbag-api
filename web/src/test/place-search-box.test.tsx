import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlaceSearchBox } from '../features/trips/place-search-box';
import { setAccessToken } from '../lib/api-client';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('PlaceSearchBox', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('debounces autocomplete, sends the same sessionToken to details, and calls onAddPlace', async () => {
    setAccessToken('test-token');
    const seenSessionTokens: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        sessionToken?: string;
      };
      if (parsed.sessionToken) {
        seenSessionTokens.push(parsed.sessionToken);
      }

      if (url.endsWith('/v1/places/autocomplete')) {
        return jsonResponse(200, {
          suggestions: [
            {
              providerPlaceId: 'ChIJ-dalat',
              text: 'Hồ Xuân Hương, Đà Lạt',
              mainText: 'Hồ Xuân Hương',
              secondaryText: 'Đà Lạt, Lâm Đồng',
            },
          ],
          provider: 'google',
          requiresGoogleAttribution: true,
        });
      }

      if (url.endsWith('/v1/places/details')) {
        return jsonResponse(200, {
          provider: 'google',
          providerPlaceId: 'ChIJ-dalat',
          name: 'Hồ Xuân Hương',
          address: 'Phường 1, Đà Lạt',
          latitude: 11.9404,
          longitude: 108.4583,
          photo: null,
          rating: 4.7,
          userRatingCount: 9000,
          requiresGoogleAttribution: true,
        });
      }

      return jsonResponse(404, { code: 'NOT_FOUND', message: 'Not found' });
    });

    const onAddPlace = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <PlaceSearchBox
        dayVersion={3}
        isAdding={false}
        onAddPlace={onAddPlace}
      />,
    );

    await user.type(screen.getByLabelText('Tìm địa điểm'), 'Hồ Xuân Hương');

    const suggestion = await screen.findByText('Hồ Xuân Hương');
    await user.click(suggestion);

    await waitFor(() => {
      expect(onAddPlace).toHaveBeenCalledWith({
        name: 'Hồ Xuân Hương',
        provider: 'google',
        providerPlaceId: 'ChIJ-dalat',
        address: 'Phường 1, Đà Lạt',
        latitude: 11.9404,
        longitude: 108.4583,
        expectedVersion: 3,
      });
    });

    expect(seenSessionTokens).toHaveLength(2);
    expect(seenSessionTokens[0]).toBe(seenSessionTokens[1]);
  });

  it('allows adding a manual place with coordinates when Google quota is exceeded', async () => {
    setAccessToken('test-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(503, {
        code: 'GOOGLE_QUOTA_EXCEEDED',
        message: 'Daily quota reached.',
      }),
    );

    const onAddPlace = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <PlaceSearchBox
        dayVersion={2}
        isAdding={false}
        onAddPlace={onAddPlace}
      />,
    );

    await user.type(screen.getByLabelText('Tìm địa điểm'), 'Quán phở');
    expect(
      await screen.findByText(/Đã chạm hạn mức tìm kiếm Google hôm nay/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm thủ công' }));
    await user.type(screen.getByLabelText('Tên địa điểm thủ công'), 'Quán phở Bát Đàn');
    await user.type(screen.getByLabelText('Vĩ độ'), '21.0332');
    await user.type(screen.getByLabelText('Kinh độ'), '105.8470');
    await user.click(
      screen.getByRole('button', { name: 'Thêm vào lịch trình' }),
    );

    await waitFor(() => {
      expect(onAddPlace).toHaveBeenCalledWith({
        name: 'Quán phở Bát Đàn',
        provider: 'manual',
        latitude: 21.0332,
        longitude: 105.847,
        expectedVersion: 2,
      });
    });
  });
});
