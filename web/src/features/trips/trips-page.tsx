import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Calendar,
  Check,
  Mail,
  MapPin,
  Plus,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../../components/app-shell';
import { useToast } from '../../components/toast-store';
import { fetchWithOfflineFallback } from '../../lib/offline-cache';
import {
  formatDateRangeVi,
  tripRoleLabel,
  tripStatusLabel,
} from '../../lib/trip-utils';
import type { CreateTripInput, TripStatus } from '../../types/api';
import { useAuth } from '../auth/auth-store';
import {
  TRIP_INVITATIONS_QUERY_KEY,
  acceptTripInvitationApi,
  declineTripInvitationApi,
  fetchTripInvitationsApi,
} from '../friends/friends-api';
import { CreateTripModal } from './create-trip-modal';
import { createTripApi, fetchTripSummaries } from './trips-api';

type StatusFilter = 'all' | TripStatus;

const FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'draft', label: 'Lên kế hoạch' },
  { value: 'active', label: 'Đang diễn ra' },
  { value: 'completed', label: 'Đã hoàn thành' },
];

const parseDateStamp = (
  isoDate: string,
): { day: string; monthLabel: string } | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) {
    return null;
  }
  const month = Number.parseInt(match[2], 10);
  const day = match[3];
  if (!Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  return { day, monthLabel: `Thg ${month}` };
};

export const TripsPage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Record<string, true>>({});

  const {
    data: trips = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['trips', 'summaries'],
    queryFn: () =>
      fetchWithOfflineFallback(user?.id, 'trips-summaries', fetchTripSummaries),
  });

  const { data: rawPendingInvitations } = useQuery({
    queryKey: TRIP_INVITATIONS_QUERY_KEY,
    queryFn: fetchTripInvitationsApi,
    retry: false,
  });
  const pendingInvitations = Array.isArray(rawPendingInvitations)
    ? rawPendingInvitations
    : [];

  const acceptInviteMutation = useMutation({
    mutationFn: (id: string) => acceptTripInvitationApi(id),
    onSuccess: (joined) => {
      void queryClient.invalidateQueries({
        queryKey: TRIP_INVITATIONS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
      toast.success('Đã tham gia chuyến đi!');
      navigate(`/trips/${encodeURIComponent(joined.tripId)}`);
    },
    onError: () => {
      toast.error('Không thể chấp nhận lời mời lúc này.');
    },
  });

  const declineInviteMutation = useMutation({
    mutationFn: (id: string) => declineTripInvitationApi(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: TRIP_INVITATIONS_QUERY_KEY,
      });
      toast.info('Đã từ chối lời mời chuyến đi.');
    },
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
            <h1 className="font-display text-[1.75rem] leading-[1.15] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[2rem]">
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
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
            <span>Tạo chuyến đi</span>
          </button>
        </div>

        {pendingInvitations.length > 0 ? (
          <section
            aria-label="Lời mời chuyến đi đang chờ"
            className="rounded-2xl border border-accent/25 bg-accent-soft/60 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Mail
                  className="size-4 shrink-0 text-accent"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  Bạn có {pendingInvitations.length} lời mời tham gia chuyến đi
                </span>
              </div>
              <Link
                to="/friends?tab=invitations"
                className="text-xs font-medium text-accent hover:text-accent-hover"
              >
                Xem tất cả
              </Link>
            </div>
            <ul className="mt-3 space-y-2">
              {pendingInvitations.slice(0, 2).map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/8 bg-surface px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {invitation.tripName}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {invitation.organizer} mời ·{' '}
                      {formatDateRangeVi(
                        invitation.startDate,
                        invitation.numberOfDays,
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={
                        acceptInviteMutation.isPending ||
                        declineInviteMutation.isPending
                      }
                      onClick={() => acceptInviteMutation.mutate(invitation.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                    >
                      <Check
                        className="size-3.5 shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>Tham gia</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        acceptInviteMutation.isPending ||
                        declineInviteMutation.isPending
                      }
                      onClick={() =>
                        declineInviteMutation.mutate(invitation.id)
                      }
                      className="rounded-lg border border-black/12 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle disabled:opacity-60"
                    >
                      Từ chối
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10">
          <div
            className="tb-scrollbar-none flex items-center gap-1 overflow-x-auto"
            role="tablist"
          >
            {FILTERS.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(item.value)}
                  className={`relative shrink-0 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'text-ink after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2px] after:rounded-full after:bg-accent'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <p className="pb-2 font-mono text-xs text-ink-muted tabular-nums sm:pb-0">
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
            {filteredTrips.map((trip) => {
              const stamp = parseDateStamp(trip.startDate);
              const previewPlaces = trip.previewPlaceNames.slice(0, 3);
              const coverUrl =
                trip.coverPhotoUrl && !failedCovers[trip.id]
                  ? trip.coverPhotoUrl
                  : null;
              return (
                <Link
                  key={trip.id}
                  to={`/trips/${trip.id}`}
                  className="tb-card tb-card-interactive group flex min-w-0 flex-col overflow-hidden rounded-2xl hover:border-accent/35 focus:outline-none focus:ring-2 focus:ring-accent/25"
                >
                  {coverUrl ? (
                    <div className="relative h-36 w-full shrink-0 overflow-hidden bg-subtle">
                      <img
                        src={coverUrl}
                        alt={`Ảnh bìa ${trip.name}`}
                        loading="lazy"
                        decoding="async"
                        data-testid={`trip-cover-${trip.id}`}
                        onError={() =>
                          setFailedCovers((prev) => ({
                            ...prev,
                            [trip.id]: true,
                          }))
                        }
                        className="tb-content-image h-full w-full object-cover"
                      />
                    </div>
                  ) : null}

                  <div className="flex min-w-0 flex-1 flex-col justify-between p-5">
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          {stamp ? (
                            <div
                              aria-hidden="true"
                              className="flex w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-subtle/80 py-1.5 text-center"
                            >
                              <span className="font-mono text-base leading-none font-semibold text-ink tabular-nums">
                                {stamp.day}
                              </span>
                              <span className="mt-1 text-[10px] leading-none font-medium text-ink-muted">
                                {stamp.monthLabel}
                              </span>
                            </div>
                          ) : null}

                          <div className="min-w-0">
                            <h2 className="line-clamp-2 text-base leading-[1.3] font-semibold text-ink transition-colors group-hover:text-accent">
                              {trip.name}
                            </h2>
                            <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-ink-muted tabular-nums">
                              <Calendar
                                className="size-3 shrink-0"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {formatDateRangeVi(
                                  trip.startDate,
                                  trip.numberOfDays,
                                )}{' '}
                                · {trip.numberOfDays} ngày
                              </span>
                            </p>
                          </div>
                        </div>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                            trip.status === 'active'
                              ? 'bg-success-soft text-success'
                              : 'bg-subtle text-ink-secondary'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`size-1.5 shrink-0 rounded-full ${
                              trip.status === 'active'
                                ? 'bg-success'
                                : trip.status === 'completed'
                                  ? 'bg-ink-muted'
                                  : 'bg-accent'
                            }`}
                          />
                          {tripStatusLabel(trip.status)}
                        </span>
                      </div>

                      {previewPlaces.length > 0 ? (
                        <ol className="mt-4 space-y-2 border-t border-black/6 pt-3.5">
                          {previewPlaces.map((place, index) => (
                            <li
                              key={`${trip.id}-preview-${index}`}
                              className="relative flex min-w-0 items-center gap-2.5 text-xs text-ink-secondary"
                            >
                              {index < previewPlaces.length - 1 ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute start-[7px] top-4 h-3.5 w-px border-s border-dashed border-accent/40"
                                />
                              ) : null}
                              <span className="relative z-10 flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[10px] font-medium text-accent ring-1 ring-accent/20 tabular-nums">
                                {index + 1}
                              </span>
                              <span className="truncate">{place}</span>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="mt-4 border-t border-black/6 pt-3.5 text-xs text-ink-muted">
                          Chưa có địa điểm trong lịch trình
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-black/6 pt-3 text-xs text-ink-secondary">
                      <div className="flex items-center gap-3.5">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Users
                            className="size-3.5 shrink-0 text-ink-muted"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          {trip.memberCount}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <MapPin
                            className="size-3.5 shrink-0 text-ink-muted"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          {trip.stopCount} điểm
                        </span>
                      </div>
                      <span className="shrink-0 whitespace-nowrap text-ink-muted">
                        {tripRoleLabel(trip.role)}
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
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
