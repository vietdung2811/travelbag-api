import { AlertCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../../components/toast-store';
import {
  authErrorMessage,
  isPasswordAuthError,
  resetPasswordApi,
  validatePasswordPair,
} from './auth-api';
import { AuthLayout } from './auth-layout';

export const ResetPasswordPage = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();

  const token = searchParams.get('token') ?? '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!token) {
      const message = 'Thiếu mã xác thực đặt lại mật khẩu từ liên kết email.';
      setError(message);
      toast.error(message, { title: 'Lỗi mật khẩu' });
      return;
    }

    const passwordError = validatePasswordPair(newPassword, confirmPassword);
    if (passwordError) {
      setError(passwordError);
      toast.error(passwordError, { title: 'Lỗi mật khẩu' });
      return;
    }

    setSubmitting(true);
    try {
      await resetPasswordApi(token, newPassword);
      toast.success(
        'Mật khẩu đã được cập nhật. Hãy đăng nhập bằng mật khẩu mới.',
      );
      navigate('/login', { replace: true, state: { resetSuccess: true } });
    } catch (err) {
      const message = authErrorMessage(err);
      setError(message);
      toast.error(message, {
        title: isPasswordAuthError(err)
          ? 'Lỗi mật khẩu'
          : 'Đặt lại mật khẩu thất bại',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Đặt lại mật khẩu"
      subtitle="Mọi phiên đăng nhập cũ sẽ được đăng xuất sau khi đổi mật khẩu"
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} />
          <span>{error}</span>
        </div>
      ) : null}

      {!token ? (
        <div className="space-y-4">
          <p className="text-sm text-[#57534E]">
            Liên kết đặt lại mật khẩu không đầy đủ. Vui lòng yêu cầu gửi lại
            email mới.
          </p>
          <Link
            to="/forgot-password"
            className="block w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-[#9A3412]"
          >
            Yêu cầu liên kết mới
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="reset-password"
              className="block text-sm font-medium text-[#1A1917]"
            >
              Mật khẩu mới
            </label>
            <input
              id="reset-password"
              type="password"
              required
              minLength={6}
              maxLength={72}
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reset-confirm"
              className="block text-sm font-medium text-[#1A1917]"
            >
              Xác nhận mật khẩu mới
            </label>
            <input
              id="reset-confirm"
              type="password"
              required
              minLength={6}
              maxLength={72}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Nhập lại mật khẩu mới"
              className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Đang cập nhật' : 'Cập nhật mật khẩu'}
          </button>
        </form>
      )}
    </AuthLayout>
  );
};
