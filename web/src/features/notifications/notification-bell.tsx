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
    if (item.available && item.tripId) {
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
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 bg-white text-[#1A1917] transition-colors hover:bg-[#EFEDE6]"
      >
        <Bell className="h-4 w-4 text-[#57534E]" strokeWidth={1.7} />
        {unreadCount > 0 ? (
          <span
            data-testid="notification-badge"
            className="absolute -top-1 -right-1 flex min-w-[18px] items-center justify-center rounded-full bg-[#C2410C] px-1 font-mono text-[10px] font-semibold text-white tabular-nums"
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
          className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-black/10 bg-white shadow-xl sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-black/8 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#1A1917]">
                Thông báo
              </h2>
              {unreadCount > 0 ? (
                <span className="rounded-full bg-[#FFF7ED] px-2 py-0.5 font-mono text-[11px] font-medium text-[#9A3412] tabular-nums">
                  {unreadCount} chưa đọc
                </span>
              ) : null}
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={markAllReadMutation.isPending}
                onClick={() => markAllReadMutation.mutate()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#C2410C] hover:text-[#9A3412] disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.7} />
                <span>Đọc tất cả</span>
              </button>
            ) : null}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#78716C]">
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.7} />
                <span>Đang tải thông báo...</span>
              </div>
            ) : isError ? (
              <div className="p-4 text-center text-xs text-[#B91C1C]">
                <p>Không tải được danh sách thông báo.</p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mt-1 font-medium underline"
                >
                  Thử lại
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-[#1A1917]">
                  Chưa có thông báo nào
                </p>
                <p className="mt-1 text-xs text-[#78716C]">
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
                      className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-[#F7F6F2] ${
                        item.isRead ? 'bg-white' : 'bg-[#FFF7ED]/55'
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                          item.isRead ? 'bg-transparent' : 'bg-[#C2410C]'
                        }`}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p
                          className={`text-xs leading-relaxed ${
                            item.available
                              ? 'text-[#1A1917]'
                              : 'text-[#78716C] italic'
                          }`}
                        >
                          {formatNotificationItemMessage(item)}
                        </p>
                        <p className="font-mono text-[11px] text-[#78716C] tabular-nums">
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
            <div className="border-t border-black/8 px-4 py-2 text-center">
              <button
                type="button"
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
                className="text-xs font-medium text-[#C2410C] hover:text-[#9A3412] disabled:opacity-50"
              >
                {isFetchingNextPage ? 'Đang tải thêm...' : 'Xem thêm thông báo'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
