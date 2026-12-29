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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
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
        className="tb-dialog relative w-full max-w-sm rounded-2xl p-6 focus:outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng hồ sơ"
          className="absolute top-4 end-4 rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-subtle hover:text-ink"
        >
          <X
            className="size-4 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>

        {isLoading ? (
          <div className="flex flex-col items-center gap-3 py-8 text-xs text-ink-muted">
            <Loader2
              className="size-5 animate-spin text-accent"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Đang tải hồ sơ…</span>
          </div>
        ) : isError ? (
          <div className="space-y-3 py-6 text-center text-xs text-danger">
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
              className="mt-4 text-lg leading-[1.3] font-semibold text-ink"
            >
              {displayName}
            </h2>
            {data?.bio ? (
              <p className="mt-2.5 max-w-[38ch] text-sm leading-relaxed text-pretty text-ink-secondary">
                {data.bio}
              </p>
            ) : (
              <p className="mt-2 text-xs text-ink-muted">
                Chưa có lời giới thiệu.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
