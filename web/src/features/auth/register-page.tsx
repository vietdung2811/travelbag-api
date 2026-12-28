import { AlertCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '../../components/toast-store';
import {
  authErrorMessage,
  isPasswordAuthError,
  validateEmailInput,
  validatePasswordPair,
} from './auth-api';
import { useAuth } from './auth-store';
import { AuthLayout } from './auth-layout';

type LocationState = {
  from?: { pathname?: string; search?: string };
};

export const RegisterPage = () => {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state ?? {}) as LocationState;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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

    const passwordError = validatePasswordPair(password, confirmPassword);
    if (passwordError) {
      setError(passwordError);
      toast.error(passwordError, { title: 'Lỗi mật khẩu' });
      return;
    }

    setSubmitting(true);
    try {
      await register(email.trim(), password);
      const target = state.from?.pathname
        ? `${state.from.pathname}${state.from.search ?? ''}`
        : '/trips';
      navigate(target, { replace: true });
    } catch (err) {
      const message = authErrorMessage(err);
      setError(message);
      toast.error(message, {
        title: isPasswordAuthError(err) ? 'Lỗi mật khẩu' : 'Đăng ký thất bại',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Tạo tài khoản"
      subtitle="Bắt đầu tạo chuyến đi và mời bạn bè cùng lên lịch trình"
    >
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
            htmlFor="register-email"
            className="block text-sm font-medium text-ink"
          >
            Email
          </label>
          <input
            id="register-email"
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
          <label
            htmlFor="register-password"
            className="block text-sm font-medium text-ink"
          >
            Mật khẩu
          </label>
          <input
            id="register-password"
            type="password"
            required
            minLength={6}
            maxLength={72}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Tối thiểu 6 ký tự"
            className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-confirm"
            className="block text-sm font-medium text-ink"
          >
            Xác nhận mật khẩu
          </label>
          <input
            id="register-confirm"
            type="password"
            required
            minLength={6}
            maxLength={72}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Nhập lại mật khẩu"
            className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Đang tạo tài khoản' : 'Tạo tài khoản'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        Đã có tài khoản?{' '}
        <Link
          to="/login"
          className="font-medium text-accent transition-colors hover:text-accent-hover hover:underline [text-underline-position:from-font] decoration-from-font"
        >
          Đăng nhập
        </Link>
      </p>
    </AuthLayout>
  );
};
