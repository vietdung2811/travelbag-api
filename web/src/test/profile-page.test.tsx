import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/toast-provider';
import { AuthContext } from '../features/auth/auth-store';
import * as profileApi from '../features/profile/profile-api';
import { ProfilePage } from '../features/profile/profile-page';
import { setAccessToken } from '../lib/api-client';
import type { ProfileResponse } from '../types/api';

const makeProfile = (
  overrides: Partial<ProfileResponse> = {},
): ProfileResponse => ({
  displayName: 'Dũng Nguyễn',
  email: 'owner@travelbag.app',
  bio: 'Thích đi Đà Lạt',
  hometown: null,
  birthday: '1999-08-20',
  avatarPhotoId: null,
  avatarUrl: null,
  version: 2,
  hometownPlaceId: null,
  hometownRequiresGoogleAttribution: false,
  ...overrides,
});

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const renderProfilePage = () => {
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
          <MemoryRouter initialEntries={['/profile']}>
            <Routes>
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/trips" element={<div>Trips</div>} />
              <Route path="/friends" element={<div>Friends</div>} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </ToastProvider>
    </QueryClientProvider>,
  );
};

describe('ProfilePage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('loads profile without hometown field and saves updated displayName, bio, and birthday', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    let savedBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/profile') && method === 'GET') {
        return Promise.resolve(jsonResponse(makeProfile()));
      }
      if (url.endsWith('/v1/profile') && method === 'PUT') {
        savedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Promise.resolve(
          jsonResponse(
            makeProfile({
              displayName: String(savedBody.displayName),
              bio: (savedBody.bio as string | null) ?? null,
              birthday: (savedBody.birthday as string | null) ?? null,
              version: 3,
            }),
          ),
        );
      }
      if (url.endsWith('/v1/friends')) {
        return Promise.resolve(
          jsonResponse({ friends: [], incoming: [], outgoing: [] }),
        );
      }
      if (url.endsWith('/v1/trip-invitations')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/v1/notifications/unread-count')) {
        return Promise.resolve(jsonResponse({ unreadCount: 0 }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderProfilePage();

    const nameInput = await screen.findByLabelText(/Tên hiển thị/);
    expect(nameInput).toHaveValue('Dũng Nguyễn');
    expect(screen.queryByLabelText(/Quê quán/i)).not.toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, 'Việt Dũng');

    const bioInput = screen.getByLabelText('Giới thiệu ngắn');
    await user.clear(bioInput);
    await user.type(bioInput, 'Đi khắp Việt Nam');

    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(savedBody).toEqual({
        displayName: 'Việt Dũng',
        bio: 'Đi khắp Việt Nam',
        hometown: null,
        birthday: '1999-08-20',
        avatarPhotoId: null,
        expectedVersion: 2,
      });
    });

    expect(await screen.findByTestId('toast-item')).toHaveTextContent(
      'Đã lưu thông tin hồ sơ.',
    );
  });

  it('handles 409 PROFILE_CONFLICT and reloads latest profile version', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    let getCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/profile') && method === 'GET') {
        getCount += 1;
        return Promise.resolve(
          jsonResponse(
            getCount === 1
              ? makeProfile({ version: 2, displayName: 'Tên cũ' })
              : makeProfile({ version: 3, displayName: 'Tên mới từ máy khác' }),
          ),
        );
      }
      if (url.endsWith('/v1/profile') && method === 'PUT') {
        return Promise.resolve(
          jsonResponse(
            { code: 'PROFILE_CONFLICT', message: 'Profile changed elsewhere' },
            409,
          ),
        );
      }
      if (url.endsWith('/v1/friends')) {
        return Promise.resolve(
          jsonResponse({ friends: [], incoming: [], outgoing: [] }),
        );
      }
      if (url.endsWith('/v1/trip-invitations')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/v1/notifications/unread-count')) {
        return Promise.resolve(jsonResponse({ unreadCount: 0 }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderProfilePage();

    const nameInput = await screen.findByLabelText(/Tên hiển thị/);
    await user.clear(nameInput);
    await user.type(nameInput, 'Tên sửa đè');
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Hồ sơ vừa được thay đổi ở thiết bị khác',
    );

    await user.click(screen.getByRole('button', { name: 'Tải lại mới nhất' }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Tên hiển thị/)).toHaveValue(
        'Tên mới từ máy khác',
      );
    });
  });

  it('uploads an avatar image and allows removing an existing avatar', async () => {
    setAccessToken('token');
    const user = userEvent.setup();
    let currentProfile = makeProfile();

    vi.spyOn(profileApi, 'uploadAvatarPhotoApi').mockResolvedValue(
      'media-avatar-1.jpg',
    );

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/v1/profile') && method === 'GET') {
        return Promise.resolve(jsonResponse(currentProfile));
      }
      if (url.endsWith('/v1/profile') && method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as {
          avatarPhotoId?: string | null;
        };
        currentProfile = makeProfile({
          version: currentProfile.version + 1,
          avatarPhotoId: body.avatarPhotoId ?? null,
          avatarUrl: body.avatarPhotoId
            ? 'https://cdn.example/avatar-thumb.jpg'
            : null,
        });
        return Promise.resolve(jsonResponse(currentProfile));
      }
      if (url.endsWith('/v1/friends')) {
        return Promise.resolve(
          jsonResponse({ friends: [], incoming: [], outgoing: [] }),
        );
      }
      if (url.endsWith('/v1/trip-invitations')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (url.endsWith('/v1/notifications/unread-count')) {
        return Promise.resolve(jsonResponse({ unreadCount: 0 }));
      }
      return Promise.resolve(jsonResponse({}));
    });

    renderProfilePage();

    await screen.findByLabelText(/Tên hiển thị/);
    const fileInput = screen.getByLabelText('Chọn ảnh đại diện');
    const avatarFile = new File(['fake-jpg'], 'avatar.jpg', {
      type: 'image/jpeg',
    });

    await user.upload(fileInput, avatarFile);

    expect(await screen.findByTestId('toast-item')).toHaveTextContent(
      'Đã cập nhật ảnh đại diện.',
    );

    await user.click(screen.getByRole('button', { name: 'Gỡ ảnh' }));

    await waitFor(() => {
      expect(currentProfile.avatarPhotoId).toBeNull();
    });
  });
});
