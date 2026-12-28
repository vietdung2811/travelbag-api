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
      className="mt-4 rounded-xl border border-black/10 bg-[#F7F6F2]/70 p-4"
    >
      <div className="flex items-center justify-between gap-2 border-b border-black/8 pb-2.5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#C2410C]" strokeWidth={1.7} />
          <h3 className="text-sm font-semibold text-[#1A1917]">
            Lịch sử thay đổi Ngày {day.dayNumber}
          </h3>
          <span className="font-mono text-xs text-[#78716C] tabular-nums">
            ({total})
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng lịch sử"
          className="rounded-md p-1 text-[#78716C] hover:bg-black/5 hover:text-[#1A1917]"
        >
          <X className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </div>

      {isLoading ? (
        <p className="py-4 text-xs text-[#78716C]">
          Đang tải lịch sử chỉnh sửa...
        </p>
      ) : isError ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
          <span>Không tải được lịch sử thay đổi.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline"
          >
            Thử lại
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="py-4 text-xs text-[#78716C]">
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
                  className="flex flex-col gap-2 rounded-lg border border-black/8 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-[#EFEDE6] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#1A1917] tabular-nums">
                        v{item.version}
                      </span>
                      <span className="rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[11px] font-medium text-[#9A3412]">
                        {ACTION_LABELS[item.action] ?? item.action}
                      </span>
                      <span className="text-xs font-medium text-[#1A1917]">
                        {item.actorName}
                      </span>
                      <span className="font-mono text-[11px] text-[#78716C] tabular-nums">
                        · {formatRevisionTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#57534E]">{item.summary}</p>
                  </div>

                  {showRestore ? (
                    <button
                      type="button"
                      disabled={restoring}
                      onClick={() => onRestore(item.version)}
                      className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-black/12 bg-white px-2.5 py-1 text-xs font-medium text-[#1A1917] transition-colors hover:bg-[#F7F6F2] disabled:opacity-50 sm:self-center"
                    >
                      <RotateCcw
                        className="h-3 w-3 text-[#C2410C]"
                        strokeWidth={1.7}
                      />
                      <span>Khôi phục</span>
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ol>

          {totalPages > 1 ? (
            <div className="mt-3 flex items-center justify-between border-t border-black/8 pt-2.5 text-xs text-[#57534E]">
              <span className="font-mono tabular-nums">
                Trang {page}/{totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-black/12 bg-white px-2 py-1 text-xs font-medium text-[#1A1917] hover:bg-[#F7F6F2] disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
                  <span>Trước</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-black/12 bg-white px-2 py-1 text-xs font-medium text-[#1A1917] hover:bg-[#F7F6F2] disabled:opacity-45"
                >
                  <span>Sau</span>
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.7} />
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};
