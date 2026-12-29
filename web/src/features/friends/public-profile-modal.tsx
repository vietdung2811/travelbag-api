import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { useRef } from 'react';
import { useDialogFocus } from '../../lib/use-dialog-focus';
import { fetchPublicProfileApi } from '../profile/profile-api';
import { UserAvatar } from '../profile/user-avatar';

export const PublicProfileModal = ({
  userId,
  fallbackName,
  fallbackAvatarUrl,
  onClose,
}: {
  userId: string | null;
  fallbackName?: string;
  fallbackAvatarUrl?: string | null;
  onClose: () => void;
}) => {
  const open = Boolean(userId);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ open, containerRef: dialogRef, onClose });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['profiles', 'public', userId],
    queryFn: () => fetchPublicProfileApi(userId!),
    enabled: Boolean(userId),
    staleTime: 2 * 60_000,
  });

  if (!userId) {
    return null;
  }

  const displayName = data?.displayName ?? fallbackName ?? 'Người dùng';
  const avatarUrl = data ? data.avatarUrl : (fallbackAvatarUrl ?? null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="public-profile-modal-title"
        tabIndex={-1}
        className="tb-popover w-full max-w-sm overflow-hidden rounded-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-black/8 bg-paper/70 px-5 py-3.5">
          <p className="text-xs font-semibold tracking-wide text-ink-secondary">
            Hồ sơ thành viên
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hồ sơ"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-black/6 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
          >
            <X
              className="size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="px-6 py-6">
          {isLoading ? (
            <div className="flex flex-col items-center gap-3 py-6 text-xs text-ink-muted">
              <Loader2
                className="size-5 animate-spin text-accent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Đang tải hồ sơ…</span>
            </div>
          ) : isError ? (
            <div className="space-y-3 py-4 text-center text-xs text-danger">
              <div className="flex items-center justify-center gap-1.5 font-medium">
                <AlertCircle
                  className="size-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Không tải được hồ sơ người dùng.</span>
              </div>
              <button
                type="button"
                onClick={() => void refetch()}
                className="rounded-lg border border-danger/25 bg-surface px-3 py-1.5 font-medium text-danger transition-colors hover:bg-danger-soft"
              >
                Thử lại
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center text-center">
              <UserAvatar name={displayName} avatarUrl={avatarUrl} size="xl" />
              <h2
                id="public-profile-modal-title"
                className="mt-4 text-lg leading-[1.3] font-semibold tracking-[-0.01em] text-ink"
              >
                {displayName}
              </h2>

              <div className="mt-4 w-full rounded-xl border border-black/6 bg-paper px-4 py-3 text-start">
                <p className="text-[11px] font-medium text-ink-muted">
                  Giới thiệu
                </p>
                {data?.bio ? (
                  <p className="mt-1 text-sm leading-relaxed text-pretty text-ink-secondary">
                    {data.bio}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-ink-muted italic">
                    Người dùng này chưa thêm lời giới thiệu.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-black/6 bg-paper/50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-black/12 bg-surface px-4 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
