import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../components/toast-store';
import {
  authErrorMessage,
  forgotPasswordApi,
  validateEmailInput,
} from './auth-api';
import { AuthLayout } from './auth-layout';

export const ForgotPasswordPage = () => {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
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

    setSubmitting(true);

    try {
      await forgotPasswordApi(email.trim());
      setSubmitted(true);
      toast.success('Yêu cầu đặt lại mật khẩu đã được gửi.');
    } catch (err) {
      const message = authErrorMessage(err);
      setError(message);
      toast.error(message, { title: 'Không thể gửi yêu cầu' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Quên mật khẩu"
      subtitle="Nhập email tài khoản để nhận liên kết đặt lại mật khẩu"
    >
      {submitted ? (
        <div className="space-y-4">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-[#15803D]/20 bg-[#F0FDF4] p-4 text-sm text-[#15803D]"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.6}
            />
            <p>
              Nếu email <span className="font-medium">{email}</span> đã đăng ký,
              liên kết đặt lại mật khẩu có hiệu lực trong 15 phút đã được gửi
              tới hộp thư của bạn.
            </p>
          </div>
          <Link
            to="/login"
            className="block w-full rounded-lg border border-black/12 bg-white px-4 py-2.5 text-center text-sm font-medium text-[#1A1917] transition-colors hover:bg-[#F7F6F2]"
          >
            Quay lại đăng nhập
          </Link>
        </div>
      ) : (
        <>
          {error ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={1.6}
              />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="forgot-email"
                className="block text-sm font-medium text-[#1A1917]"
              >
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="ban@example.com"
                className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Đang gửi yêu cầu' : 'Gửi liên kết đặt lại'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#57534E]">
            Nhớ lại mật khẩu?{' '}
            <Link
              to="/login"
              className="font-medium text-[#C2410C] hover:text-[#9A3412]"
            >
              Đăng nhập
            </Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
};
