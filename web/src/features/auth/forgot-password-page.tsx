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
            className="flex items-start gap-2.5 rounded-lg border border-success/20 bg-success-soft p-4 text-sm leading-normal text-pretty text-success"
          >
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p>
              Nếu email <span className="font-medium">{email}</span> đã đăng ký,
              liên kết đặt lại mật khẩu có hiệu lực trong 15 phút đã được gửi
              tới hộp thư của bạn.
            </p>
          </div>
          <Link
            to="/login"
            className="block w-full rounded-lg border border-black/12 bg-surface px-4 py-2.5 text-center text-sm font-medium text-ink transition-colors hover:bg-paper"
          >
            Quay lại đăng nhập
          </Link>
        </div>
      ) : (
        <>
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
                htmlFor="forgot-email"
                className="block text-sm font-medium text-ink"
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
                className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent/30 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Đang gửi yêu cầu' : 'Gửi liên kết đặt lại'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            Nhớ lại mật khẩu?{' '}
            <Link
              to="/login"
              className="font-medium text-accent transition-colors hover:text-accent-hover hover:underline [text-underline-position:from-font] decoration-from-font"
            >
              Đăng nhập
            </Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
};
