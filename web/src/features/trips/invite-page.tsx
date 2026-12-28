import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, Calendar, Compass, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiClientError } from '../../lib/api-client';
import { formatDateRangeVi, formatDateVi } from '../../lib/trip-utils';
import { useAuth } from '../auth/auth-store';
import { joinInvitationApi, previewInvitationApi } from './sharing-api';

export const InvitePage = () => {
  const { token = '' } = useParams();
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [joinError, setJoinError] = useState<string | null>(null);

  const {
    data: preview,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['invitations', 'preview', token],
    queryFn: () => previewInvitationApi(token),
    enabled: token.length > 0,
    retry: false,
  });

  const joinMutation = useMutation({
    mutationFn: () => joinInvitationApi(token),
    onSuccess: (result) => {
      navigate(`/trips/${result.tripId}`, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setJoinError(err.message);
      } else {
        setJoinError('Không thể tham gia chuyến đi. Vui lòng thử lại.');
      }
    },
  });

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper p-6 text-ink">
      <div className="w-full max-w-md space-y-6">
        <Link to="/trips" className="inline-flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
            <Compass
              className="size-4 shrink-0"
              strokeWidth={2}
              absoluteStrokeWidth
              aria-hidden="true"
            />
          </span>
          <span className="text-base font-semibold text-ink">TravelBag</span>
        </Link>

        <div className="tb-card rounded-2xl p-6 sm:p-8">
          {isLoading || authLoading ? (
            <p className="text-sm text-ink-secondary">
              Đang kiểm tra liên kết lời mời
            </p>
          ) : isError || !preview ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft p-3.5 text-sm leading-normal text-pretty text-danger"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  Liên kết mời này không tồn tại, đã hết hạn hoặc đã bị chủ
                  chuyến đi thu hồi.
                </span>
              </div>
              <Link
                to="/trips"
                className="block w-full rounded-lg border border-black/12 bg-surface px-4 py-2.5 text-center text-sm font-medium text-ink transition-colors hover:bg-paper"
              >
                Về danh sách chuyến đi
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-accent">
                  Lời mời tham gia chuyến đi
                </p>
                <h1 className="text-2xl leading-[1.2] font-semibold tracking-[-0.015em] text-balance text-ink">
                  {preview.name}
                </h1>
              </div>

              <div className="space-y-2 rounded-xl border border-black/8 bg-paper p-4 text-xs text-ink-secondary">
                <p className="flex items-center gap-2 font-mono tabular-nums">
                  <Calendar
                    className="size-3.5 shrink-0 text-ink-muted"
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                  <span>
                    {formatDateRangeVi(preview.startDate, preview.numberOfDays)}{' '}
                    ({preview.numberOfDays} ngày)
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <UserCheck
                    className="size-3.5 shrink-0 text-ink-muted"
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                  <span>Người tổ chức: {preview.organizer}</span>
                </p>
                <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                  Hiệu lực đến {formatDateVi(preview.expiresAt.slice(0, 10))}
                </p>
              </div>

              {joinError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-xs leading-normal text-pretty text-danger"
                >
                  <AlertCircle
                    className="mt-0.5 size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{joinError}</span>
                </div>
              ) : null}

              {user ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={joinMutation.isPending}
                    onClick={() => joinMutation.mutate()}
                    className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {joinMutation.isPending
                      ? 'Đang tham gia'
                      : 'Tham gia chuyến đi'}
                  </button>
                  <p className="text-center text-xs text-ink-muted">
                    Đang đăng nhập với {user.email}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <Link
                    to="/login"
                    state={{ from: location }}
                    className="block w-full rounded-lg bg-accent px-4 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                  >
                    Đăng nhập để tham gia
                  </Link>
                  <Link
                    to="/register"
                    state={{ from: location }}
                    className="block w-full rounded-lg border border-black/12 bg-surface px-4 py-2.5 text-center text-sm font-medium text-ink transition-colors hover:bg-paper"
                  >
                    Tạo tài khoản mới
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
