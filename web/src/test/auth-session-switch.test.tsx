import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/toast-provider';
import { AuthProvider } from '../features/auth/auth-context';
import { LoginPage } from '../features/auth/login-page';
import { ProtectedRoute } from '../features/auth/protected-route';
import { ProfilePage } from '../features/profile/profile-page';
import { setAccessToken } from '../lib/api-client';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('AuthProvider session switch isolation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
  });

  it('clears React Query profile cache on logout and login so user01 never sees previous user profile', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      const headers = new Headers(init?.headers);
      const auth = headers.get('Authorization');

      if (url.endsWith('/v1/auth/refresh') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 'u-dung', email: 'vietdung281104@example.com' },
            accessToken: 'token-dung',
            accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
          }),
        );
      }
      if (url.endsWith('/v1/auth/logout') && method === 'POST') {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.endsWith('/v1/auth/login') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 'u-01', email: 'user01@example.com' },
            accessToken: 'token-user01',
            accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
          }),
        );
      }
      if (url.endsWith('/v1/profile') && method === 'GET') {
        if (auth === 'Bearer token-user01') {
          return Promise.resolve(
            jsonResponse({
              displayName: 'User 01',
              email: 'user01@example.com',
              bio: 'Bio của User 01',
              hometown: null,
              birthday: null,
              avatarPhotoId: null,
              avatarUrl: null,
              version: 1,
              hometownPlaceId: null,
              hometownRequiresGoogleAttribution: false,
            }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            displayName: 'vietdung281104',
            email: 'vietdung281104@example.com',
            bio: 'Bio của Dũng',
            hometown: null,
            birthday: null,
            avatarPhotoId: null,
            avatarUrl: null,
            version: 1,
            hometownPlaceId: null,
            hometownRequiresGoogleAttribution: false,
          }),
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

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/profile']}>
          <ToastProvider>
            <AuthProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<ProtectedRoute />}>
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/trips" element={<ProfilePage />} />
                </Route>
              </Routes>
            </AuthProvider>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // 1. Logged in as vietdung281104 initially
    expect(await screen.findByLabelText(/Tên hiển thị/)).toHaveValue(
      'vietdung281104',
    );
    expect(screen.getByLabelText('Email tài khoản')).toHaveValue(
      'vietdung281104@example.com',
    );

    // 2. Logout
    await user.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    expect(await screen.findByLabelText('Email')).toBeInTheDocument();

    // 3. Log in as user01
    await user.type(screen.getByLabelText('Email'), 'user01@example.com');
    await user.type(screen.getByLabelText('Mật khẩu'), 'matkhau123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    // 4. Profile must immediately reflect user01, NEVER stale vietdung281104
    await waitFor(() => {
      expect(screen.getByLabelText(/Tên hiển thị/)).toHaveValue('User 01');
    });
    expect(screen.getByLabelText('Email tài khoản')).toHaveValue(
      'user01@example.com',
    );
    expect(screen.queryByText('vietdung281104')).not.toBeInTheDocument();
  });
});
