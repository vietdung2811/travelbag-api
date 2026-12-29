import { AlertCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../../components/toast-store';
import {
  authErrorMessage,
  isPasswordAuthError,
  validateEmailInput,
  validatePasswordInput,
} from './auth-api';
import { useAuth } from './auth-store';
import { AuthLayout } from './auth-layout';

type LocationState = {
  from?: { pathname?: string; search?: string };
  resetSuccess?: boolean;
};

export const LoginPage = () => {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const emailError = validateEmailInput(email);
    if (emailError) {
      setError(emailError);
      toast.error(emailError, { title: 'Thông tin chưa hợp lệ' });
      return;
    }

    const passwordError = validatePasswordInput(password);
    if (passwordError) {
      setError(passwordError);
      toast.error(passwordError, { title: 'Lỗi mật khẩu' });
      return;
    }

    setSubmitting(true);

    try {
      await login(email.trim(), password);
      const target = state.from?.pathname
        ? `${state.from.pathname}${state.from.search ?? ''}`
        : '/trips';
      navigate(target, { replace: true });
    } catch (err) {
      const message = authErrorMessage(err);
      setError(message);
      toast.error(message, {
        title: isPasswordAuthError(err) ? 'Lỗi mật khẩu' : 'Đăng nhập thất bại',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Đăng nhập"
      subtitle="Truy cập các chuyến đi đang lên kế hoạch cùng nhóm"
    >
      {state.resetSuccess ? (
        <div
          role="status"
          className="mb-4 rounded-lg border border-success/20 bg-success-soft px-3.5 py-2.5 text-sm leading-normal text-pretty text-success"
        >
          Mật khẩu đã được cập nhật. Hãy đăng nhập bằng mật khẩu mới.
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-sm leading-normal text-pretty text-danger"
        >
          <AlertCircle
            className="mt-0.5 size-4 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-ink"
          >
            Email
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="ban@example.com"
            className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-ink"
            >
              Mật khẩu
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-accent transition-colors hover:text-accent-hover hover:underline [text-underline-position:from-font] decoration-from-font"
            >
              Quên mật khẩu
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            required
            minLength={6}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Nhập mật khẩu"
            className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Đang đăng nhập' : 'Đăng nhập'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        Chưa có tài khoản?{' '}
        <Link
          to="/register"
          className="font-medium text-accent transition-colors hover:text-accent-hover hover:underline [text-underline-position:from-font] decoration-from-font"
        >
          Tạo tài khoản mới
        </Link>
      </p>
    </AuthLayout>
  );
};
