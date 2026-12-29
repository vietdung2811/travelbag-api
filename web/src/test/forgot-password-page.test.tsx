import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/toast-provider';
import { ForgotPasswordPage } from '../features/auth/forgot-password-page';

const renderForgotPassword = () =>
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={['/forgot-password']}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/login" element={<div>Login route</div>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );

describe('ForgotPasswordPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates invalid email format with toast and skips API request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();

    renderForgotPassword();

    await user.type(screen.getByLabelText('Email'), 'khong-hop-le');
    await user.click(
      screen.getByRole('button', { name: 'Gửi liên kết đặt lại' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Địa chỉ email chưa đúng định dạng.',
    );
    expect(screen.getByTestId('toast-item')).toHaveAttribute(
      'data-toast-variant',
      'error',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('submits valid email to forgot-password API and displays confirmation + success toast', async () => {
    let submittedEmail = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { email: string };
      submittedEmail = body.email;
      return new Response(JSON.stringify({ accepted: true }), {
        status: 202,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const user = userEvent.setup();
    renderForgotPassword();

    await user.type(screen.getByLabelText('Email'), '  vietdung@example.com  ');
    await user.click(
      screen.getByRole('button', { name: 'Gửi liên kết đặt lại' }),
    );

    expect(submittedEmail).toBe('vietdung@example.com');
    expect(
      await screen.findByText(
        /liên kết đặt lại mật khẩu có hiệu lực trong 15 phút/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByTestId('toast-item')).toHaveAttribute(
      'data-toast-variant',
      'success',
    );
    expect(
      screen.getByRole('link', { name: 'Quay lại đăng nhập' }),
    ).toHaveAttribute('href', '/login');
  });

  it('displays server rate-limit error banner and error toast', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'AUTH_RATE_LIMITED',
          message: 'Too many requests',
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const user = userEvent.setup();
    renderForgotPassword();

    await user.type(screen.getByLabelText('Email'), 'vietdung@example.com');
    await user.click(
      screen.getByRole('button', { name: 'Gửi liên kết đặt lại' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Thao tác quá nhiều lần. Vui lòng thử lại sau ít phút.',
    );
    expect(screen.getByTestId('toast-item')).toHaveAttribute(
      'data-toast-variant',
      'error',
    );
  });
});
