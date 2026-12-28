import { AlertCircle, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { buildCreateTripPayload, todayIsoDate } from '../../lib/trip-utils';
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
      <div className="w-full max-w-lg rounded-2xl border border-black/10 bg-white p-6 shadow-lg">
        <div className="flex items-center justify-between border-b border-black/8 pb-4">
          <h2
            id="create-trip-title"
            className="text-lg font-semibold text-[#1A1917]"
          >
            Tạo chuyến đi mới
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-lg p-1.5 text-[#78716C] transition-colors hover:bg-black/5 hover:text-[#1A1917]"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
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
            />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="trip-name"
              className="block text-sm font-medium text-[#1A1917]"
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
              className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="trip-start-date"
                className="block text-sm font-medium text-[#1A1917]"
              >
                Ngày khởi hành
              </label>
              <input
                id="trip-start-date"
                type="date"
                required
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 font-mono text-sm text-[#1A1917] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="trip-days"
                className="block text-sm font-medium text-[#1A1917]"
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
                className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 font-mono text-sm text-[#1A1917] tabular-nums focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="trip-note"
              className="block text-sm font-medium text-[#1A1917]"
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
              className="w-full rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-black/8 bg-[#F7F6F2]/70 p-3 text-xs text-[#57534E]">
            <input
              type="checkbox"
              checked={requireApproval}
              onChange={(event) => setRequireApproval(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-black/20 accent-[#C2410C]"
            />
            <span>
              <strong className="block font-medium text-[#1A1917]">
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
              className="rounded-lg border border-black/12 bg-white px-4 py-2 text-sm font-medium text-[#1A1917] transition-colors hover:bg-[#F7F6F2]"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#9A3412] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? 'Đang tạo' : 'Tạo chuyến đi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
