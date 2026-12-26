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
        title: isPasswordAuthError(err)
          ? 'Lỗi mật khẩu'
          : 'Đăng nhập thất bại',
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
          className="mb-4 rounded-lg border border-[#15803D]/20 bg-[#F0FDF4] px-3.5 py-2.5 text-sm text-[#15803D]"
        >
          Mật khẩu đã được cập nhật. Hãy đăng nhập bằng mật khẩu mới.
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} />
          <span>{error}</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-[#1A1917]"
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
            className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-[#1A1917]"
            >
              Mật khẩu
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-[#C2410C] hover:text-[#9A3412]"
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
            className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Đang đăng nhập' : 'Đăng nhập'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#57534E]">
        Chưa có tài khoản?{' '}
        <Link
          to="/register"
          className="font-medium text-[#C2410C] hover:text-[#9A3412]"
        >
          Tạo tài khoản mới
        </Link>
      </p>
    </AuthLayout>
  );
};
