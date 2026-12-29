import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  History,
  RotateCcw,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ItineraryRevisionAction, TripDay } from '../../types/api';
import { fetchDayHistoryApi } from './trips-api';

const HISTORY_PAGE_SIZE = 5;

const ACTION_LABELS: Record<ItineraryRevisionAction, string> = {
  place_added: 'Thêm điểm',
  place_updated: 'Cập nhật',
  place_removed: 'Xoá điểm',
  places_reordered: 'Sắp xếp',
  day_finalized: 'Chốt ngày',
  day_unfinalized: 'Mở khoá',
  day_restored: 'Khôi phục',
};

const formatRevisionTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

export const DayHistoryPanel = ({
  tripId,
  day,
  canRestore,
  restoring,
  onRestore,
  onClose,
}: {
  tripId: string;
  day: TripDay;
  canRestore: boolean;
  restoring: boolean;
  onRestore: (targetVersion: number) => void;
  onClose: () => void;
}) => {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [day.id]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['trips', 'day-history', tripId, day.id, page],
    queryFn: () => fetchDayHistoryApi(tripId, day.id, page, HISTORY_PAGE_SIZE),
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  return (
    <div
      data-testid="day-history-panel"
      className="mt-4 rounded-xl border border-black/8 bg-paper/75 p-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-black/8 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <History
            className="size-4 shrink-0 text-accent"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <h3 className="truncate text-sm font-semibold text-ink">
            Lịch sử thay đổi Ngày {day.dayNumber}
          </h3>
          <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
            ({total})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng lịch sử"
          className="shrink-0 rounded-md p-1 text-ink-muted hover:bg-black/5 hover:text-ink"
        >
          <X
            className="size-4 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </button>
      </div>

      {isLoading ? (
        <p className="py-4 text-xs text-ink-muted">
          Đang tải lịch sử chỉnh sửa…
        </p>
      ) : isError ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger">
          <AlertCircle
            className="size-3.5 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>Không tải được lịch sử thay đổi.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline [text-underline-position:from-font] decoration-from-font"
          >
            Thử lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="py-4 text-xs text-ink-muted">
          Chưa có thay đổi nào được ghi lại cho ngày này.
        </p>
      ) : (
        <>
          <ol className="mt-3 space-y-2">
            {items.map((item) => {
              const showRestore =
                canRestore &&
                item.version !== day.version &&
                item.action !== 'day_finalized';

              return (
                <li
                  key={item.id}
                  className="tb-card flex flex-col gap-2 rounded-lg px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink tabular-nums">
                        v{item.version}
                      </span>
                      <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-accent-hover">
                        {ACTION_LABELS[item.action] ?? item.action}
                      </span>
                      <span className="text-xs font-medium text-ink">
                        {item.actorName}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                        · {formatRevisionTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs leading-normal text-pretty break-words text-ink-secondary">
                      {item.summary}
                    </p>
                  </div>

                  {showRestore ? (
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => onRestore(item.version)}
                      className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-black/12 bg-surface py-1 ps-2 pe-2.5 text-xs font-medium text-ink transition-colors hover:bg-paper disabled:opacity-50 sm:self-center"
                    >
                      <RotateCcw
                        className="size-3 shrink-0 text-accent"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Khôi phục</span>
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ol>

          {totalPages > 1 ? (
            <div className="mt-3 flex items-center justify-between border-t border-black/8 pt-2.5 text-xs text-ink-secondary">
              <span className="font-mono tabular-nums">
                Trang {page}/{totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-black/12 bg-surface px-2 py-1 text-xs font-medium text-ink hover:bg-paper disabled:opacity-45"
                >
                  <ChevronLeft
                    className="size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Trước</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-black/12 bg-surface px-2 py-1 text-xs font-medium text-ink hover:bg-paper disabled:opacity-45"
                >
                  <span>Sau</span>
                  <ChevronRight
                    className="size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};
