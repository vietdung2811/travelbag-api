import { AlertCircle, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { buildCreateTripPayload, todayIsoDate } from '../../lib/trip-utils';
import { useDialogFocus } from '../../lib/use-dialog-focus';
import type { CreateTripInput } from '../../types/api';

export const CreateTripModal = ({
  open,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateTripInput) => Promise<void>;
  isSubmitting: boolean;
}) => {
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState(todayIsoDate);
  const [numberOfDays, setNumberOfDays] = useState(3);
  const [note, setNote] = useState('');
  const [requireApproval, setRequireApproval] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus({ open, containerRef: dialogRef, onClose });

  if (!open) {
    return null;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmed = name.trim();
    if (!trimmed) {
      setError('Vui lòng nhập tên chuyến đi.');
      return;
    }

    try {
      const payload: CreateTripInput = {
        ...buildCreateTripPayload({
          name: trimmed,
          startDate,
          numberOfDays,
          note,
        }),
        requireApproval,
      };
      await onSubmit(payload);
      setName('');
      setNote('');
      setNumberOfDays(3);
      setRequireApproval(true);
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Không thể tạo chuyến đi lúc này. Vui lòng thử lại.');
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-trip-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="tb-popover max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl p-6 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 border-b border-black/8 pb-4">
          <h2
            id="create-trip-title"
            className="text-lg leading-[1.25] font-semibold text-balance text-ink"
          >
            Tạo chuyến đi mới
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
              htmlFor="trip-name"
              className="block text-sm font-medium text-ink"
            >
              Tên chuyến đi
            </label>
            <input
              id="trip-name"
              type="text"
              required
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ví dụ: Đà Lạt 3 ngày cùng nhóm"
              className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="trip-start-date"
                className="block text-sm font-medium text-ink"
              >
                Ngày khởi hành
              </label>
              <input
                id="trip-start-date"
                type="date"
                required
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="trip-days"
                className="block text-sm font-medium text-ink"
              >
                Số ngày (1–30)
              </label>
              <input
                id="trip-days"
                type="number"
                required
                min={1}
                max={30}
                value={numberOfDays}
                onChange={(event) =>
                  setNumberOfDays(
                    Math.min(30, Math.max(1, Number(event.target.value) || 1)),
                  )
                }
                className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="trip-note"
              className="block text-sm font-medium text-ink"
            >
              Ghi chú chung (tuỳ chọn)
            </label>
            <textarea
              id="trip-note"
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ghi nhanh phương tiện, điểm hẹn hoặc ngân sách dự kiến"
              className="w-full rounded-lg border border-black/15 bg-surface px-3.5 py-2.5 text-base leading-normal text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-black/8 bg-paper/80 p-3.5 text-xs leading-relaxed text-ink-secondary">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(event) => setRequireApproval(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 rounded border-black/20 accent-accent"
            />
            <span className="min-w-0 text-pretty">
              <strong className="block font-medium text-ink">
                Yêu cầu duyệt & bình chọn nhóm khi sửa lịch trình
              </strong>
              Mọi thay đổi của thành viên sẽ gửi thành đề xuất để cả nhóm bình
              chọn (👍/👎) và chủ chuyến đi phê duyệt trước khi áp dụng.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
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
              {isSubmitting ? 'Đang tạo' : 'Tạo chuyến đi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
