import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NotificationItem } from '../../types/api';
import { useAuth } from '../auth/auth-store';
import {
  fetchNotificationsApi,
  fetchUnreadNotificationsCountApi,
  formatNotificationItemMessage,
  markAllNotificationsReadApi,
  markNotificationReadApi,
} from './notifications-api';
import { useUserNotificationsRealtime } from './use-user-notifications-realtime';

const formatTimeVi = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

export const NotificationBell = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

  useUserNotificationsRealtime(Boolean(user));

  const { data: unreadData } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: fetchUnreadNotificationsCountApi,
    enabled: Boolean(user),
    refetchInterval: 60_000,
    retry: false,
  });

  const {
    data: pagesData,
    isLoading,
    isError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['notifications', 'list'],
    queryFn: ({ pageParam }) => fetchNotificationsApi(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage?.nextCursor ?? undefined,
    enabled: Boolean(user) && open,
    retry: false,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationReadApi(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'unread-count'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: markAllNotificationsReadApi,
    onSuccess: () => {
      queryClient.setQueryData(['notifications', 'unread-count'], {
        unreadCount: 0,
      });
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });
    },
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const items = useMemo(
    () =>
      (pagesData?.pages ?? []).flatMap((page) =>
        Array.isArray(page?.items) ? page.items : [],
      ),
    [pagesData],
  );

  const unreadCount =
    typeof pagesData?.pages?.[0]?.unreadCount === 'number'
      ? pagesData.pages[0].unreadCount
      : typeof unreadData?.unreadCount === 'number'
        ? unreadData.unreadCount
        : 0;

  if (!user) {
    return null;
  }

  const handleSelectItem = (item: NotificationItem) => {
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
    setOpen(false);
    if (!item.available) {
      return;
    }
    if (item.kind === 'friend_request') {
      navigate('/friends?tab=requests');
      return;
    }
    if (item.kind === 'friend_accepted') {
      navigate('/friends');
      return;
    }
    if (item.kind === 'trip_invitation') {
      navigate('/friends?tab=invitations');
      return;
    }
    if (item.tripId) {
      navigate(`/trips/${encodeURIComponent(item.tripId)}`);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Thông báo"
        aria-expanded={open}
        aria-haspopup="dialog"
        className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-surface text-ink transition-colors hover:bg-subtle"
      >
        <Bell
          className="size-4 shrink-0 text-ink-secondary"
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
        {unreadCount > 0 ? (
          <span
            data-testid="notification-badge"
            className="absolute -top-1 -end-1 flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-white tabular-nums"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Hộp thông báo"
          data-testid="notification-dropdown"
          className="tb-popover fixed inset-x-3 top-16 z-40 overflow-hidden rounded-2xl sm:absolute sm:inset-x-auto sm:top-auto sm:end-0 sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-black/8 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">Thông báo</h2>
              {unreadCount > 0 ? (
                <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap text-accent-hover tabular-nums">
                  {unreadCount} chưa đọc
                </span>
              ) : null}
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={markAllReadMutation.isPending}
                onClick={() => markAllReadMutation.mutate()}
                className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent transition-colors hover:text-accent-hover disabled:opacity-50"
              >
                <CheckCheck
                  className="size-3.5 shrink-0"
                  strokeWidth={1.75}
                  absoluteStrokeWidth
                  aria-hidden="true"
                />
                <span>Đọc tất cả</span>
              </button>
            ) : null}
          </div>

          <div className="max-h-[min(24rem,calc(100dvh-6rem))] overflow-y-auto overscroll-contain">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
                <Loader2
                  className="size-4 shrink-0 animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Đang tải thông báo…</span>
              </div>
            ) : isError ? (
              <div className="p-4 text-center text-xs text-danger">
                <p>Không tải được danh sách thông báo.</p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-1 font-medium underline [text-underline-position:from-font] decoration-from-font"
                >
                  Thử lại
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink">
                  Chưa có thông báo nào
                </p>
                <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
                  Hoạt động mới từ bạn bè và các chuyến đi sẽ hiển thị tại đây.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-black/6">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className={`flex w-full items-start gap-2.5 px-4 py-3 text-start transition-colors hover:bg-paper ${
                        item.isRead ? 'bg-surface' : 'bg-accent-soft/55'
                      }`}
                    >
                      <span
                        className={`mt-1.5 size-2 shrink-0 rounded-full ${
                          item.isRead ? 'bg-transparent' : 'bg-accent'
                        }`}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className={`text-xs leading-relaxed text-pretty break-words ${
                            item.available
                              ? 'text-ink'
                              : 'text-ink-muted italic'
                          }`}
                        >
                          {formatNotificationItemMessage(item)}
                        </p>
                        <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                          {formatTimeVi(item.createdAt)}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {hasNextPage ? (
            <div className="border-t border-black/8 px-4 py-2.5 text-center">
              <button
                type="button"
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
                className="text-xs font-medium text-accent transition-colors hover:text-accent-hover disabled:opacity-50"
              >
                {isFetchingNextPage ? 'Đang tải thêm…' : 'Xem thêm thông báo'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
