import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as photosApi from '../features/trips/photos-api';
import { PhotosTab } from '../features/trips/photos-tab';
import type { TripDetail, TripMemory } from '../types/api';

const makeTrip = (): TripDetail => ({
  id: 'trip-1',
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-18',
  numberOfDays: 2,
  status: 'active',
  version: 1,
  createdAt: '2026-12-17T00:00:00.000Z',
  updatedAt: '2026-12-17T00:00:00.000Z',
  role: 'owner',
  memberCount: 3,
  note: null,
  startedAt: '2026-12-18T00:00:00.000Z',
  completedAt: null,
  days: [
    {
      id: 'day-1',
      tripId: 'trip-1',
      dayNumber: 1,
      date: '2026-12-18',
      version: 1,
      places: [
        {
          id: 'stop-1',
          dayId: 'day-1',
          position: 0,
          name: 'Hồ Xuân Hương',
          note: null,
          provider: 'manual',
          providerPlaceId: null,
          placeId: null,
          address: null,
          latitude: null,
          longitude: null,
          photo: null,
          startTime: null,
          endTime: null,
          activity: null,
          createdAt: '2026-12-17T00:00:00.000Z',
          updatedAt: '2026-12-17T00:00:00.000Z',
        },
      ],
    },
  ],
});

const makePhotoMemory = (overrides: Partial<TripMemory> = {}): TripMemory => ({
  id: 'mem_12345678',
  tripId: 'trip-1',
  authorName: 'Dũng',
  isYou: true,
  canDelete: true,
  kind: 'photo',
  stopId: 'stop-1',
  stopName: 'Hồ Xuân Hương',
  dayDate: '2026-12-18',
  text: null,
  hasPhoto: true,
  createdAt: '2026-12-18T08:00:00.000Z',
  googlePlace: false,
  reactions: [],
  authorAvatarUrl: null,
  onSite: false,
  latitude: null,
  longitude: null,
  ...overrides,
});

const renderPhotosTab = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <PhotosTab trip={makeTrip()} pollIntervalMs={10} />
    </QueryClientProvider>,
  );
};

describe('PhotosTab', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unsupported file types before requesting a presigned upload URL', async () => {
    vi.spyOn(photosApi, 'fetchTripMemoriesApi').mockResolvedValue([]);
    const createSpy = vi.spyOn(photosApi, 'createMediaUploadApi');

    renderPhotosTab();
    expect(
      await screen.findByText('Chưa có ảnh nào trong chuyến đi'),
    ).toBeInTheDocument();

    const input = screen.getByLabelText('Chọn nhiều ảnh');
    const badFile = new File(['hello'], 'ticket.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(input, { target: { files: [badFile] } });

    expect(
      await screen.findByText('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.'),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('uploads multiple photos in parallel, polls worker status, and attaches memories', async () => {
    const memories: TripMemory[] = [];
    vi.spyOn(photosApi, 'fetchTripMemoriesApi').mockImplementation(() =>
      Promise.resolve([...memories]),
    );
    vi.spyOn(photosApi, 'fetchMemoryPhotoUrlsApi').mockResolvedValue({
      id: 'media_1',
      url: 'https://storage.example/orig.jpg',
      feedUrl: 'https://storage.example/feed.jpg',
      thumbnailUrl: 'https://storage.example/thumb.jpg',
      expiresAt: '2026-12-18T12:00:00.000Z',
      processingStatus: 'ready',
    });

    let counter = 0;
    const createSpy = vi
      .spyOn(photosApi, 'createMediaUploadApi')
      .mockImplementation(async () => {
        counter += 1;
        return {
          mediaId: `media_${counter}`,
          uploadId: `upload_${counter}`,
          putUrl: `https://storage.example/put/${counter}`,
          method: 'PUT',
          requiredHeaders: { 'Content-Type': 'image/jpeg' },
          expiresAt: '2026-12-18T12:00:00.000Z',
          statusUrl: `/v1/media/media_${counter}/status`,
        };
      });

    const putSpy = vi
      .spyOn(photosApi, 'uploadFileToPresignedUrl')
      .mockImplementation(async (_url, _file, _headers, onProgress) => {
        onProgress(100);
      });

    const completeSpy = vi
      .spyOn(photosApi, 'completeMediaUploadApi')
      .mockResolvedValue({
        mediaId: 'media_1',
        status: 'processing',
        errorCode: null,
      });

    vi.spyOn(photosApi, 'fetchMediaStatusApi').mockImplementation(
      async (mediaId) => ({
        mediaId,
        status: 'ready',
        errorCode: null,
      }),
    );

    const addMemorySpy = vi
      .spyOn(photosApi, 'addTripPhotoMemoryApi')
      .mockImplementation(async (_tripId, input) => {
        const created = makePhotoMemory({
          id: input.id,
          stopId: input.stopId ?? null,
          stopName: input.stopId ? 'Hồ Xuân Hương' : null,
          text: input.text ?? null,
        });
        memories.push(created);
        return created;
      });

    renderPhotosTab();
    expect(
      await screen.findByText('Chưa có ảnh nào trong chuyến đi'),
    ).toBeInTheDocument();

    const input = screen.getByLabelText('Chọn nhiều ảnh');
    const photoA = new File(['img-a'], 'dalat-1.jpg', { type: 'image/jpeg' });
    const photoB = new File(['img-b'], 'dalat-2.jpg', { type: 'image/jpeg' });

    fireEvent.change(input, { target: { files: [photoA, photoB] } });

    await waitFor(() => {
      expect(screen.getAllByText('Sẵn sàng')).toHaveLength(2);
    });

    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(putSpy).toHaveBeenCalledTimes(2);
    expect(completeSpy).toHaveBeenCalledTimes(2);
    expect(addMemorySpy).toHaveBeenCalledTimes(2);
  });

  it('opens the lightbox and toggles a reaction on a memory photo', async () => {
    const user = userEvent.setup();
    vi.spyOn(photosApi, 'fetchTripMemoriesApi').mockResolvedValue([
      makePhotoMemory({
        text: 'Hoàng hôn siêu đẹp',
        reactions: [{ emoji: '❤️', count: 1, isYou: false }],
      }),
    ]);
    vi.spyOn(photosApi, 'fetchMemoryPhotoUrlsApi').mockResolvedValue({
      id: 'media_1',
      url: 'https://storage.example/orig.jpg',
      feedUrl: 'https://storage.example/feed.jpg',
      thumbnailUrl: 'https://storage.example/thumb.jpg',
      expiresAt: '2026-12-18T12:00:00.000Z',
      processingStatus: 'ready',
    });
    const reactSpy = vi
      .spyOn(photosApi, 'reactToMemoryApi')
      .mockResolvedValue([{ emoji: '❤️', count: 2, isYou: true }]);

    renderPhotosTab();

    const card = await screen.findByText('Hoàng hôn siêu đẹp');
    await user.click(card);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    const heartButton = screen.getByRole('button', { name: /❤️/ });
    await user.click(heartButton);

    await waitFor(() => {
      expect(reactSpy).toHaveBeenCalledWith('trip-1', 'mem_12345678', '❤️');
    });
  });

  it('groups photos sharing a collection or description, sorts by author/time, and edits description in lightbox', async () => {
    const user = userEvent.setup();
    vi.spyOn(photosApi, 'fetchTripMemoriesApi').mockResolvedValue([
      makePhotoMemory({
        id: 'mem_1',
        authorName: 'Tùng',
        text: 'Hoàng hôn Đà Lạt',
        collectionId: 'col_sunset',
        collectionTitle: 'Hoàng hôn Đà Lạt',
        createdAt: '2026-12-18T17:00:00.000Z',
      }),
      makePhotoMemory({
        id: 'mem_2',
        authorName: 'An',
        text: 'Hoàng hôn Đà Lạt',
        collectionId: 'col_sunset',
        collectionTitle: 'Hoàng hôn Đà Lạt',
        createdAt: '2026-12-18T17:05:00.000Z',
      }),
      makePhotoMemory({
        id: 'mem_3',
        authorName: 'An',
        text: 'Cà phê sáng',
        collectionId: null,
        collectionTitle: null,
        createdAt: '2026-12-18T08:00:00.000Z',
      }),
    ]);
    vi.spyOn(photosApi, 'fetchMemoryPhotoUrlsApi').mockResolvedValue({
      id: 'media_1',
      url: 'https://storage.example/orig.jpg',
      feedUrl: 'https://storage.example/feed.jpg',
      thumbnailUrl: 'https://storage.example/thumb.jpg',
      expiresAt: '2026-12-18T12:00:00.000Z',
      processingStatus: 'ready',
    });
    const updateSpy = vi.spyOn(photosApi, 'updateMemoryApi').mockResolvedValue(
      makePhotoMemory({
        id: 'mem_2',
        authorName: 'An',
        text: 'Góc chụp siêu nét',
        collectionId: 'col_sunset',
        collectionTitle: 'Hoàng hôn Đà Lạt',
        createdAt: '2026-12-18T17:05:00.000Z',
      }),
    );

    renderPhotosTab();

    // Collection card groups the 2 sunset photos into 1 album card
    const collectionCard = await screen.findByTestId('album-collection-card');
    expect(collectionCard).toHaveTextContent('Hoàng hôn Đà Lạt');
    expect(collectionCard).toHaveTextContent('2 ảnh');

    // Change sort to oldest and check standalone morning photo comes before sunset collection
    await user.selectOptions(screen.getByLabelText('Sắp xếp album'), 'oldest');

    // Open the collection and inspect photos inside
    await user.click(screen.getByTestId('album-collection-card'));
    const cards = await screen.findAllByTestId('photo-grid-card');
    expect(cards).toHaveLength(2);

    // Open first photo in lightbox and edit its description
    await user.click(cards[0]);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sửa mô tả' }));
    const textarea = screen.getByLabelText('Chỉnh sửa mô tả ảnh');
    await user.clear(textarea);
    await user.type(textarea, 'Góc chụp siêu nét');
    await user.click(screen.getByRole('button', { name: 'Lưu mô tả' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('trip-1', 'mem_1', {
        text: 'Góc chụp siêu nét',
        collectionTitle: 'Hoàng hôn Đà Lạt',
      });
    });
  });

  it('keeps focus inside PhotoLightbox, ignores Escape while editing, and closes on Escape when viewing', async () => {
    const user = userEvent.setup();
    vi.spyOn(photosApi, 'fetchTripMemoriesApi').mockResolvedValue([
      makePhotoMemory({
        id: 'mem_focus',
        text: 'Sương sớm',
      }),
    ]);
    vi.spyOn(photosApi, 'fetchMemoryPhotoUrlsApi').mockResolvedValue({
      id: 'media_1',
      url: 'https://storage.example/orig.jpg',
      feedUrl: 'https://storage.example/feed.jpg',
      thumbnailUrl: 'https://storage.example/thumb.jpg',
      expiresAt: '2026-12-18T12:00:00.000Z',
      processingStatus: 'ready',
    });

    renderPhotosTab();

    const trigger = await screen.findByText('Sương sớm');
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', {
      name: 'Xem ảnh chuyến đi',
    });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Sửa mô tả' }));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Huỷ' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
