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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F6F2] p-6 text-[#1A1917]">
      <div className="w-full max-w-md space-y-6">
        <Link to="/trips" className="inline-flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C2410C] text-white">
            <Compass className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <span className="text-base font-semibold tracking-tight text-[#1A1917]">
            TravelBag
          </span>
        </Link>

        <div className="rounded-2xl border border-black/8 bg-white p-6 shadow-xs sm:p-8">
          {isLoading || authLoading ? (
            <p className="text-sm text-[#57534E]">
              Đang kiểm tra liên kết lời mời
            </p>
          ) : isError || !preview ? (
            <div className="space-y-4">
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] p-3.5 text-sm text-[#B91C1C]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.6}
                />
                <span>
                  Liên kết mời này không tồn tại, đã hết hạn hoặc đã bị chủ
                  chuyến đi thu hồi.
                </span>
              </div>
              <Link
                to="/trips"
                className="block w-full rounded-lg border border-black/12 bg-white px-4 py-2.5 text-center text-sm font-medium text-[#1A1917] hover:bg-[#F7F6F2]"
              >
                Về danh sách chuyến đi
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#C2410C]">
                  Lời mời tham gia chuyến đi
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-[#1A1917]">
                  {preview.name}
                </h1>
              </div>

              <div className="space-y-2 rounded-xl border border-black/8 bg-[#F7F6F2] p-4 text-xs text-[#57534E]">
                <p className="flex items-center gap-2 font-mono tabular-nums">
                  <Calendar
                    className="h-3.5 w-3.5 text-[#78716C]"
                    strokeWidth={1.6}
                  />
                  <span>
                    {formatDateRangeVi(preview.startDate, preview.numberOfDays)}{' '}
                    ({preview.numberOfDays} ngày)
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <UserCheck
                    className="h-3.5 w-3.5 text-[#78716C]"
                    strokeWidth={1.6}
                  />
                  <span>Người tổ chức: {preview.organizer}</span>
                </p>
                <p className="font-mono text-[11px] text-[#78716C] tabular-nums">
                  Hiệu lực đến {formatDateVi(preview.expiresAt.slice(0, 10))}
                </p>
              </div>

              {joinError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]"
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.6}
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
                    className="w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] disabled:opacity-60"
                  >
                    {joinMutation.isPending
                      ? 'Đang tham gia'
                      : 'Tham gia chuyến đi'}
                  </button>
                  <p className="text-center text-xs text-[#78716C]">
                    Đang đăng nhập với {user.email}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <Link
                    to="/login"
                    state={{ from: location }}
                    className="block w-full rounded-lg bg-[#C2410C] px-4 py-2.5 text-center text-sm font-medium text-white transition-colors hover:bg-[#9A3412]"
                  >
                    Đăng nhập để tham gia
                  </Link>
                  <Link
                    to="/register"
                    state={{ from: location }}
                    className="block w-full rounded-lg border border-black/12 bg-white px-4 py-2.5 text-center text-sm font-medium text-[#1A1917] transition-colors hover:bg-[#F7F6F2]"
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
