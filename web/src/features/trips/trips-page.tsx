import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Calendar, MapPin, Plus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../../components/app-shell';
import {
  formatDateRangeVi,
  tripRoleLabel,
  tripStatusLabel,
} from '../../lib/trip-utils';
import type { CreateTripInput, TripStatus } from '../../types/api';
import { CreateTripModal } from './create-trip-modal';
import { createTripApi, fetchTripSummaries } from './trips-api';

type StatusFilter = 'all' | TripStatus;

const FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'draft', label: 'Lên kế hoạch' },
  { value: 'active', label: 'Đang diễn ra' },
  { value: 'completed', label: 'Đã hoàn thành' },
];

export const TripsPage = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);

  const {
    data: trips = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['trips', 'summaries'],
    queryFn: fetchTripSummaries,
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateTripInput) => createTripApi(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
      navigate(`/trips/${created.id}`);
    },
  });

  const filteredTrips = useMemo(
    () =>
      filter === 'all' ? trips : trips.filter((trip) => trip.status === filter),
    [trips, filter],
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#1A1917]">
              Chuyến đi của bạn
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Chọn một chuyến đi để lên lịch trình, quản lý ảnh, checklist và
              chia tiền cùng nhóm
            </p>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/30"
          >
            <Plus className="h-4 w-4" strokeWidth={1.8} />
            <span>Tạo chuyến đi</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/8 pb-3">
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {FILTERS.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(item.value)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#1A1917] text-white'
                      : 'text-[#57534E] hover:bg-black/5 hover:text-[#1A1917]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <p className="font-mono text-xs text-[#78716C] tabular-nums">
            {filteredTrips.length} chuyến đi
          </p>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-44 rounded-2xl border border-black/6 bg-white p-5"
              >
                <div className="h-4 w-2/3 rounded bg-[#EFEDE6]" />
                <div className="mt-3 h-3 w-1/2 rounded bg-[#EFEDE6]" />
                <div className="mt-8 h-3 w-full rounded bg-[#EFEDE6]" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-[#B91C1C]/20 bg-[#FEF2F2] p-6 text-sm text-[#B91C1C]">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="h-4 w-4" strokeWidth={1.6} />
              <span>Không tải được danh sách chuyến đi</span>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-lg border border-[#B91C1C]/25 bg-white px-3.5 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2]"
            >
              Thử tải lại
            </button>
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/15 bg-white p-10 text-center">
            <p className="text-base font-medium text-[#1A1917]">
              Chưa có chuyến đi nào
            </p>
            <p className="mt-1 text-sm text-[#57534E]">
              Tạo chuyến đi đầu tiên để bắt đầu thêm địa điểm và mời bạn bè cùng
              lên kế hoạch
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#9A3412]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.8} />
              <span>Tạo chuyến đi mới</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredTrips.map((trip) => (
              <Link
                key={trip.id}
                to={`/trips/${trip.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-black/8 bg-white p-5 transition-colors hover:border-[#C2410C]/40 focus:outline-none focus:ring-2 focus:ring-[#C2410C]/25"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-2 text-base font-semibold text-[#1A1917] group-hover:text-[#C2410C]">
                      {trip.name}
                    </h2>
                    <span className="shrink-0 rounded-md bg-[#EFEDE6] px-2 py-0.5 text-xs font-medium text-[#57534E]">
                      {tripStatusLabel(trip.status)}
                    </span>
                  </div>

                  <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-[#78716C] tabular-nums">
                    <Calendar
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.6}
                    />
                    <span>
                      {formatDateRangeVi(trip.startDate, trip.numberOfDays)} ·{' '}
                      {trip.numberOfDays} ngày
                    </span>
                  </p>

                  {trip.previewPlaceNames.length > 0 ? (
                    <ol className="mt-4 space-y-1.5 border-t border-black/6 pt-3">
                      {trip.previewPlaceNames
                        .slice(0, 3)
                        .map((place, index) => (
                          <li
                            key={`${trip.id}-preview-${index}`}
                            className="flex items-center gap-2 text-xs text-[#57534E]"
                          >
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#FFF7ED] font-mono text-[10px] font-medium text-[#C2410C] tabular-nums">
                              {index + 1}
                            </span>
                            <span className="truncate">{place}</span>
                          </li>
                        ))}
                    </ol>
                  ) : (
                    <p className="mt-4 border-t border-black/6 pt-3 text-xs text-[#78716C]">
                      Chưa có địa điểm trong lịch trình
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-black/6 pt-3 text-xs text-[#57534E]">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Users
                        className="h-3.5 w-3.5 text-[#78716C]"
                        strokeWidth={1.6}
                      />
                      {trip.memberCount}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <MapPin
                        className="h-3.5 w-3.5 text-[#78716C]"
                        strokeWidth={1.6}
                      />
                      {trip.stopCount} điểm
                    </span>
                  </div>
                  <span className="text-[#78716C]">
                    {tripRoleLabel(trip.role)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <CreateTripModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        isSubmitting={createMutation.isPending}
        onSubmit={async (payload) => {
          await createMutation.mutateAsync(payload);
        }}
      />
    </AppShell>
  );
};
