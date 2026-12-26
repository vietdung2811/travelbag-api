import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/toast-provider';
import { useToast } from '../components/toast-store';
import { AuthProvider } from '../features/auth/auth-context';
import { LoginPage } from '../features/auth/login-page';
import { RegisterPage } from '../features/auth/register-page';
import { ResetPasswordPage } from '../features/auth/reset-password-page';

const ToastTriggerHarness = () => {
  const toast = useToast();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          toast.error('Mật khẩu chưa hợp lệ.', {
            title: 'Lỗi mật khẩu',
            durationMs: 2_000,
          })
        }
      >
        Trigger error
      </button>
      <button
        type="button"
        onClick={() => toast.success('Lưu thành công.', { durationMs: 0 })}
      >
        Trigger sticky
      </button>
    </div>
  );
};

describe('ToastProvider and auth password error toasts', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('auto-dismisses timed toasts and allows manual dismiss', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <ToastTriggerHarness />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger error' }));
    expect(screen.getByTestId('toast-item')).toHaveTextContent(
      'Mật khẩu chưa hợp lệ.',
    );

    act(() => {
      vi.advanceTimersByTime(2_100);
    });
    expect(screen.queryByTestId('toast-item')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trigger sticky' }));
    expect(screen.getByTestId('toast-item')).toHaveTextContent(
      'Lưu thành công.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo' }));
    expect(screen.queryByTestId('toast-item')).not.toBeInTheDocument();
  });

  it('shows a password error toast on LoginPage for short password without calling login API', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 401 }));

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/login']}>
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email'), 'owner@travelbag.app');
    await user.type(screen.getByLabelText('Mật khẩu'), '123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const toast = await screen.findByTestId('toast-item');
    expect(toast).toHaveAttribute('data-toast-variant', 'error');
    expect(toast).toHaveTextContent('Lỗi mật khẩu');
    expect(toast).toHaveTextContent('Mật khẩu phải có ít nhất 6 ký tự.');

    const loginCalls = fetchSpy.mock.calls.filter(([input]) =>
      String(input).endsWith('/v1/auth/login'),
    );
    expect(loginCalls).toHaveLength(0);
  });

  it('shows a password error toast on LoginPage when server rejects credentials', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/v1/auth/refresh')) {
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
        <ToastProvider>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email'), 'owner@travelbag.app');
    await user.type(screen.getByLabelText('Mật khẩu'), 'wrong-pass');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    const toast = await screen.findByTestId('toast-item');
    expect(toast).toHaveAttribute('data-toast-variant', 'error');
    expect(toast).toHaveTextContent('Lỗi mật khẩu');
    expect(toast).toHaveTextContent('Email hoặc mật khẩu chưa đúng.');
  });

  it('shows a password error toast on RegisterPage when confirm password does not match', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 401 }),
    );

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/register']}>
        <ToastProvider>
          <AuthProvider>
            <RegisterPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Email'), 'new@travelbag.app');
    await user.type(screen.getByLabelText('Mật khẩu'), 'secret123');
    await user.type(screen.getByLabelText('Xác nhận mật khẩu'), 'secret999');
    await user.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));

    const toast = await screen.findByTestId('toast-item');
    expect(toast).toHaveAttribute('data-toast-variant', 'error');
    expect(toast).toHaveTextContent('Lỗi mật khẩu');
    expect(toast).toHaveTextContent('Mật khẩu xác nhận không khớp.');
  });

  it('shows a password error toast on ResetPasswordPage when reset token is invalid', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'INVALID_RESET_TOKEN',
          message: 'Reset token expired.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/reset-password?token=expired-tok']}>
        <ToastProvider>
          <Routes>
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('Mật khẩu mới'), 'newpass123');
    await user.type(
      screen.getByLabelText('Xác nhận mật khẩu mới'),
      'newpass123',
    );
    await user.click(
      screen.getByRole('button', { name: 'Cập nhật mật khẩu' }),
    );

    const toast = await screen.findByTestId('toast-item');
    expect(toast).toHaveAttribute('data-toast-variant', 'error');
    expect(toast).toHaveTextContent('Lỗi mật khẩu');
    expect(toast).toHaveTextContent(
      'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
    );
  });
});
