import { AlertCircle, Trash2, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { buildUpdatedTripDays } from '../../lib/trip-utils';
import { useDialogFocus } from '../../lib/use-dialog-focus';
import type { TripDetail, UpdateTripInput } from '../../types/api';

export const EditTripModal = ({
  trip,
  open,
  onClose,
  onSubmit,
  onDelete,
  isSubmitting,
  isDeleting,
}: {
  trip: TripDetail;
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: UpdateTripInput) => Promise<void>;
  onDelete: () => void;
  isSubmitting: boolean;
  isDeleting: boolean;
}) => {
  const isOwner = trip.role === 'owner';

  const [name, setName] = useState(trip.name);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [numberOfDays, setNumberOfDays] = useState(trip.numberOfDays);
  const [note, setNote] = useState(trip.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus({ open, containerRef: dialogRef, onClose });

  if (!open) {
    return null;
  }

  const droppedStopsCount = trip.days
    .filter((day) => day.dayNumber > numberOfDays)
    .reduce((sum, day) => sum + day.places.length, 0);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const payload: UpdateTripInput = {
      note: note.trim(),
      expectedVersion: trip.version,
    };

    if (isOwner) {
      const trimmedName = name.trim();
      if (!trimmedName) {
        setError('Vui lòng nhập tên chuyến đi.');
        return;
      }
      payload.name = trimmedName;
      payload.startDate = startDate;
      payload.numberOfDays = numberOfDays;
      if (startDate !== trip.startDate || numberOfDays !== trip.numberOfDays) {
        payload.days = buildUpdatedTripDays(trip.days, startDate, numberOfDays);
      }
    }

    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        onClose();
        return;
      }
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Không thể cập nhật chuyến đi. Vui lòng thử lại.');
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-trip-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="tb-popover max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl p-6 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-black/8 pb-4">
          <h2
            id="edit-trip-title"
            className="text-lg leading-[1.25] font-semibold text-balance text-ink"
          >
            Chỉnh sửa chuyến đi
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="shrink-0 rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-black/5 hover:text-ink"
          >
            <X
              className="size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-sm leading-normal text-pretty text-danger"
          >
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="edit-trip-name"
              className="block text-sm font-medium text-ink"
            >
              Tên chuyến đi
            </label>
            <input
              id="edit-trip-name"
              type="text"
              required
              disabled={!isOwner}
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-paper disabled:text-ink-muted sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-trip-start"
                className="block text-sm font-medium text-ink"
              >
                Ngày khởi hành
              </label>
              <input
                id="edit-trip-start"
                type="date"
                required
                disabled={!isOwner}
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-paper disabled:text-ink-muted sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-trip-days"
                className="block text-sm font-medium text-ink"
              >
                Số ngày (1–30)
              </label>
              <input
                id="edit-trip-days"
                type="number"
                required
                disabled={!isOwner}
                min={1}
                max={30}
                value={numberOfDays}
                onChange={(event) =>
                  setNumberOfDays(
                    Math.min(30, Math.max(1, Number(event.target.value) || 1)),
                  )
                }
                className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-paper disabled:text-ink-muted sm:text-sm"
              />
            </div>
          </div>

          {!isOwner ? (
            <p className="text-xs leading-normal text-pretty text-ink-muted">
              Chỉ chủ chuyến đi mới đổi được tên, ngày khởi hành và số ngày. Bạn
              vẫn có thể cập nhật ghi chú chung.
            </p>
          ) : null}

          {isOwner && droppedStopsCount > 0 ? (
            <div className="rounded-lg border border-accent/30 bg-accent-soft px-3.5 py-2.5 text-xs leading-normal text-pretty text-accent-hover">
              Giảm còn {numberOfDays} ngày sẽ xoá {droppedStopsCount} địa điểm ở
              các ngày bị cắt.
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label
              htmlFor="edit-trip-note"
              className="block text-sm font-medium text-ink"
            >
              Ghi chú chung
            </label>
            <textarea
              id="edit-trip-note"
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ghi nhanh phương tiện, điểm hẹn hoặc ngân sách dự kiến"
              className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base leading-normal text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/8 pt-4">
            {isOwner ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={onDelete}
                    className="rounded-lg bg-danger px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-red-800 disabled:opacity-60"
                  >
                    {isDeleting ? 'Đang xoá' : 'Xác nhận xoá'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="text-xs text-ink-secondary transition-colors hover:text-ink"
                  >
                    Thôi
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg py-2 ps-2 pe-2.5 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
                >
                  <Trash2
                    className="size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Xoá chuyến đi</span>
                </button>
              )
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-black/12 bg-surface px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-paper"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? 'Đang lưu' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
