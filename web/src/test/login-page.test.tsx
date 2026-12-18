import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../features/auth/auth-context';
import { LoginPage } from '../features/auth/login-page';

describe('LoginPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders login form, links to forgot-password/register, and shows Vietnamese error on 401', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/refresh')) {
        return new Response(null, { status: 401 });
      }
      return new Response(
        JSON.stringify({
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email'), 'owner@travelbag.app');
    await user.type(screen.getByLabelText('Mật khẩu'), 'wrong-pass');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email hoặc mật khẩu chưa đúng.',
    );
    expect(screen.getByRole('link', { name: 'Quên mật khẩu' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(
      screen.getByRole('link', { name: 'Tạo tài khoản mới' }),
    ).toHaveAttribute('href', '/register');
  });
});
