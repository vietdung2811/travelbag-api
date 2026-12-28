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
        className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-6 shadow-lg focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-black/8 pb-4">
          <h2
            id="edit-trip-title"
            className="text-lg font-semibold text-[#1A1917]"
          >
            Chỉnh sửa chuyến đi
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-lg p-1.5 text-[#78716C] transition-colors hover:bg-black/5 hover:text-[#1A1917]"
          >
            <X className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#B91C1C]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="edit-trip-name"
              className="block text-sm font-medium text-[#1A1917]"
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
              className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20 disabled:bg-[#F7F6F2] disabled:text-[#78716C]"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-trip-start"
                className="block text-sm font-medium text-[#1A1917]"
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
                className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 font-mono text-sm text-[#1A1917] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20 disabled:bg-[#F7F6F2] disabled:text-[#78716C]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-trip-days"
                className="block text-sm font-medium text-[#1A1917]"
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
                className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 font-mono text-sm text-[#1A1917] tabular-nums focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20 disabled:bg-[#F7F6F2] disabled:text-[#78716C]"
              />
            </div>
          </div>

          {!isOwner ? (
            <p className="text-xs text-[#78716C]">
              Chỉ chủ chuyến đi mới đổi được tên, ngày khởi hành và số ngày. Bạn
              vẫn có thể cập nhật ghi chú chung.
            </p>
          ) : null}

          {isOwner && droppedStopsCount > 0 ? (
            <div className="rounded-lg border border-[#C2410C]/30 bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#9A3412]">
              Giảm còn {numberOfDays} ngày sẽ xoá {droppedStopsCount} địa điểm ở
              các ngày bị cắt.
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label
              htmlFor="edit-trip-note"
              className="block text-sm font-medium text-[#1A1917]"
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
              className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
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
                    className="rounded-lg bg-[#B91C1C] px-3 py-2 text-xs font-medium text-white hover:bg-[#991B1B] disabled:opacity-60"
                  >
                    {isDeleting ? 'Đang xoá' : 'Xác nhận xoá'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="text-xs text-[#57534E] hover:text-[#1A1917]"
                  >
                    Thôi
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEF2F2]"
                >
                  <Trash2
                    className="h-3.5 w-3.5"
                    strokeWidth={1.6}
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
                className="rounded-lg border border-black/12 bg-white px-4 py-2 text-sm font-medium text-[#1A1917] transition-colors hover:bg-[#F7F6F2]"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60"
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
