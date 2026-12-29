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
          <div className="min-w-0">
            <h1 className="text-2xl leading-[1.2] font-semibold tracking-[-0.015em] text-balance text-ink">
              Chuyến đi của bạn
            </h1>
            <p className="mt-1.5 max-w-[65ch] text-sm leading-normal text-pretty text-ink-secondary">
              Chọn một chuyến đi để lên lịch trình, quản lý ảnh, checklist và
              chia tiền cùng nhóm
            </p>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-accent py-2.5 ps-3.5 pe-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover focus:outline-none focus:ring-2 focus:ring-accent/30"
          >
            <Plus
              className="size-4 shrink-0"
              strokeWidth={2}
              absoluteStrokeWidth
              aria-hidden="true"
            />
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
                      ? 'bg-ink text-white'
                      : 'text-ink-secondary hover:bg-black/5 hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <p className="font-mono text-xs text-ink-muted tabular-nums">
            {filteredTrips.length} chuyến đi
          </p>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((item) => (
              <div key={item} className="tb-card h-44 rounded-2xl p-5">
                <div className="h-4 w-2/3 rounded bg-subtle" />
                <div className="mt-3 h-3 w-1/2 rounded bg-subtle" />
                <div className="mt-8 h-3 w-full rounded bg-subtle" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-danger/20 bg-danger-soft p-6 text-sm text-danger">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle
                className="size-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Không tải được danh sách chuyến đi</span>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-lg border border-danger/25 bg-surface px-3.5 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
            >
              Thử tải lại
            </button>
          </div>
        ) : filteredTrips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/15 bg-surface p-10 text-center">
            <p className="text-base font-medium text-ink">
              Chưa có chuyến đi nào
            </p>
            <p className="mx-auto mt-1.5 max-w-[48ch] text-sm leading-normal text-pretty text-ink-secondary">
              Tạo chuyến đi đầu tiên để bắt đầu thêm địa điểm và mời bạn bè cùng
              lên kế hoạch
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-accent py-2 ps-3.5 pe-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
            >
              <Plus
                className="size-4 shrink-0"
                strokeWidth={2}
                absoluteStrokeWidth
                aria-hidden="true"
              />
              <span>Tạo chuyến đi mới</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredTrips.map((trip) => (
              <Link
                key={trip.id}
                to={`/trips/${trip.id}`}
                className="tb-card tb-card-interactive group flex min-w-0 flex-col justify-between rounded-2xl p-5 hover:border-accent/35 focus:outline-none focus:ring-2 focus:ring-accent/25"
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2.5">
                    <h2 className="line-clamp-2 text-base leading-[1.3] font-semibold text-ink transition-colors group-hover:text-accent">
                      {trip.name}
                    </h2>
                    <span className="shrink-0 rounded-md bg-subtle px-2 py-0.5 text-xs font-medium whitespace-nowrap text-ink-secondary">
                      {tripStatusLabel(trip.status)}
                    </span>
                  </div>

                  <p className="mt-2 flex items-center gap-1.5 font-mono text-xs text-ink-muted tabular-nums">
                    <Calendar
                      className="size-3.5 shrink-0"
                      strokeWidth={1.6}
                      aria-hidden="true"
                    />
                    <span className="truncate">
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
                            className="flex min-w-0 items-center gap-2 text-xs text-ink-secondary"
                          >
                            <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[10px] font-medium text-accent tabular-nums">
                              {index + 1}
                            </span>
                            <span className="truncate">{place}</span>
                          </li>
                        ))}
                    </ol>
                  ) : (
                    <p className="mt-4 border-t border-black/6 pt-3 text-xs text-ink-muted">
                      Chưa có địa điểm trong lịch trình
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/6 pt-3 text-xs text-ink-secondary">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Users
                        className="size-3.5 shrink-0 text-ink-muted"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                      {trip.memberCount}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <MapPin
                        className="size-3.5 shrink-0 text-ink-muted"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                      {trip.stopCount} điểm
                    </span>
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-ink-muted">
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
