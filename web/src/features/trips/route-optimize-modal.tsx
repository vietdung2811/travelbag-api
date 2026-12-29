import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Route,
  Sparkles,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  TRANSPORT_MODE_META,
  formatDistanceKmVi,
  formatDurationMinVi,
  hasCoordinates,
  optimizeDayRoute,
  type TransportMode,
} from '../../lib/itinerary-route';
import { useDialogFocus } from '../../lib/use-dialog-focus';
import type { TripPlace } from '../../types/api';

export const RouteOptimizeModal = ({
  open,
  dayNumber,
  places,
  mode,
  isProposalMode,
  applying,
  onApply,
  onClose,
}: {
  open: boolean;
  dayNumber: number;
  places: TripPlace[];
  mode: TransportMode;
  isProposalMode: boolean;
  applying: boolean;
  onApply: (placeIds: string[]) => void;
  onClose: () => void;
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ open, containerRef: dialogRef, onClose });

  const locatedPlaces = useMemo(() => places.filter(hasCoordinates), [places]);
  const hasTimedStops = useMemo(
    () => locatedPlaces.some((item) => Boolean(item.startTime)),
    [locatedPlaces],
  );

  const defaultStartId = locatedPlaces[0]?.id ?? '';
  const [startPlaceId, setStartPlaceId] = useState(defaultStartId);
  const [endPlaceId, setEndPlaceId] = useState('');
  const [preserveTimedOrder, setPreserveTimedOrder] = useState(hasTimedStops);

  const effectiveStartId = locatedPlaces.some(
    (item) => item.id === startPlaceId,
  )
    ? startPlaceId
    : defaultStartId;

  const effectiveEndId =
    endPlaceId &&
    endPlaceId !== effectiveStartId &&
    locatedPlaces.some((item) => item.id === endPlaceId)
      ? endPlaceId
      : null;

  const result = useMemo(
    () =>
      optimizeDayRoute(places, {
        mode,
        startPlaceId: effectiveStartId || null,
        endPlaceId: effectiveEndId,
        preserveTimedOrder: hasTimedStops ? preserveTimedOrder : false,
      }),
    [
      places,
      mode,
      effectiveStartId,
      effectiveEndId,
      hasTimedStops,
      preserveTimedOrder,
    ],
  );

  if (!open) {
    return null;
  }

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
        aria-labelledby="route-optimize-title"
        tabIndex={-1}
        className="tb-popover flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-black/8 bg-paper/70 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <Route
              className="size-4 shrink-0 text-accent"
              strokeWidth={1.85}
              aria-hidden="true"
            />
            <h2
              id="route-optimize-title"
              className="truncate text-sm font-semibold text-ink"
            >
              Tối ưu lộ trình Ngày {dayNumber} (
              {TRANSPORT_MODE_META[mode].label})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại tối ưu lộ trình"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-black/6 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
          >
            <X
              className="size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto overscroll-contain px-5 py-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="route-start-stop"
                className="block text-xs font-medium text-ink"
              >
                Điểm xuất phát
              </label>
              <select
                id="route-start-stop"
                value={effectiveStartId}
                onChange={(event) => {
                  const next = event.target.value;
                  setStartPlaceId(next);
                  if (endPlaceId === next) {
                    setEndPlaceId('');
                  }
                }}
                className="mt-1 w-full rounded-lg border border-black/15 bg-surface px-2.5 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
              >
                {locatedPlaces.map((place, index) => (
                  <option key={place.id} value={place.id}>
                    #{index + 1} · {place.name ?? 'Địa điểm'}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="route-end-stop"
                className="block text-xs font-medium text-ink"
              >
                Điểm kết thúc
              </label>
              <select
                id="route-end-stop"
                value={effectiveEndId ?? ''}
                onChange={(event) => setEndPlaceId(event.target.value)}
                className="mt-1 w-full rounded-lg border border-black/15 bg-surface px-2.5 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
              >
                <option value="">Tự do (ngắn nhất)</option>
                {locatedPlaces
                  .filter((place) => place.id !== effectiveStartId)
                  .map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name ?? 'Địa điểm'}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {hasTimedStops ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-black/8 bg-paper/75 px-3.5 py-2.5 text-xs text-ink">
              <input
                type="checkbox"
                checked={preserveTimedOrder}
                onChange={(event) =>
                  setPreserveTimedOrder(event.target.checked)
                }
                className="mt-0.5 size-3.5 shrink-0 accent-accent"
              />
              <span className="leading-relaxed text-pretty">
                <strong className="font-medium">
                  Giữ nguyên thứ tự các điểm đã đặt giờ cố định
                </strong>{' '}
                (chỉ tối ưu các điểm chưa có giờ vào khoảng trống gần nhất).
              </span>
            </label>
          ) : null}

          <div
            data-testid="route-optimize-comparison"
            className="rounded-xl border border-black/8 bg-paper p-4"
          >
            {result.alreadyOptimal ? (
              <div className="flex items-start gap-2.5 text-xs text-success">
                <CheckCircle2
                  className="mt-0.5 size-4 shrink-0"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Lộ trình hiện tại đã tối ưu rồi!
                  </p>
                  <p className="font-mono text-[11px] text-ink-secondary tabular-nums">
                    Tổng quãng đường ước tính:{' '}
                    {formatDistanceKmVi(result.currentDistanceKm)} · ~
                    {formatDurationMinVi(result.currentDurationMin)}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                    <Sparkles
                      className="size-3.5 shrink-0"
                      strokeWidth={1.85}
                      aria-hidden="true"
                    />
                    <span>
                      Tiết kiệm {formatDistanceKmVi(result.savedDistanceKm)} ( -
                      {result.savedPercent}%)
                    </span>
                  </span>
                  {result.savedDurationMin > 0 ? (
                    <span className="rounded-full bg-success-soft px-2 py-0.5 font-mono text-[11px] font-medium text-success tabular-nums">
                      -{formatDurationMinVi(result.savedDurationMin)} di chuyển
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums">
                  <span className="text-ink-muted line-through">
                    {formatDistanceKmVi(result.currentDistanceKm)} (~
                    {formatDurationMinVi(result.currentDurationMin)})
                  </span>
                  <ArrowRight
                    className="size-3.5 shrink-0 text-ink-muted"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-ink">
                    {formatDistanceKmVi(result.optimizedDistanceKm)} (~
                    {formatDurationMinVi(result.optimizedDurationMin)})
                  </span>
                </div>
              </div>
            )}
          </div>

          {result.timedOrderChanged ? (
            <div className="flex items-start gap-2 rounded-xl border border-accent/25 bg-accent-soft px-3.5 py-2.5 text-xs leading-normal text-pretty text-accent-hover">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>
                Một số điểm đã đặt giờ bị đổi thứ tự để rút ngắn quãng đường.
                Bạn nên kiểm tra lại khung giờ sau khi áp dụng.
              </span>
            </div>
          ) : null}

          <div>
            <p className="text-xs font-medium text-ink-secondary">
              Thứ tự xem trước ({result.orderedPlaces.length} điểm)
            </p>
            <ol className="mt-2 divide-y divide-black/6 rounded-xl border border-black/8 bg-surface">
              {result.orderedPlaces.map((place, index) => (
                <li
                  key={place.id}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[11px] font-semibold text-accent-hover tabular-nums">
                      {index + 1}
                    </span>
                    <span className="truncate font-medium text-ink">
                      {place.name ?? 'Địa điểm'}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {place.startTime ? (
                      <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary tabular-nums">
                        {place.startTime}
                      </span>
                    ) : null}
                    {!hasCoordinates(place) ? (
                      <span className="rounded bg-paper px-1.5 py-0.5 text-[10px] text-ink-muted">
                        Chưa có tọa độ
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-black/6 bg-paper/50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-black/12 bg-surface px-3.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={result.alreadyOptimal || applying}
            onClick={() =>
              onApply(result.orderedPlaces.map((place) => place.id))
            }
            className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/35"
          >
            {applying
              ? 'Đang áp dụng…'
              : isProposalMode
                ? 'Gửi đề xuất thứ tự mới'
                : 'Áp dụng thứ tự mới'}
          </button>
        </div>
      </div>
    </div>
  );
};
