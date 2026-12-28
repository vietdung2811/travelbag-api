import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  GitPullRequest,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import type {
  ChangeRequestAction,
  ChangeRequestStatus,
  ChangeRequestVoteValue,
  TripDay,
} from '../../types/api';
import {
  approveDayProposalApi,
  cancelDayProposalApi,
  fetchDayProposalsApi,
  rejectDayProposalApi,
  voteDayProposalApi,
} from './trips-api';

const ACTION_LABELS: Record<ChangeRequestAction, string> = {
  place_added: 'Thêm điểm',
  place_updated: 'Sửa điểm',
  place_removed: 'Xoá điểm',
  places_reordered: 'Sắp xếp',
};

const STATUS_STYLES: Record<
  ChangeRequestStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Chờ duyệt',
    className: 'bg-[#FFF7ED] text-[#9A3412]',
  },
  approved: {
    label: 'Đã duyệt',
    className: 'bg-[#F0FDF4] text-[#15803D]',
  },
  rejected: {
    label: 'Từ chối',
    className: 'bg-[#FEF2F2] text-[#B91C1C]',
  },
  cancelled: {
    label: 'Đã huỷ',
    className: 'bg-[#EFEDE6] text-[#57534E]',
  },
};

const formatTimeVi = (iso: string): string => {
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

export const DayProposalsPanel = ({
  tripId,
  day,
  onDayApproved,
  onClose,
}: {
  tripId: string;
  day: TripDay;
  onDayApproved: (updatedDay: TripDay) => void;
  onClose: () => void;
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [panelError, setPanelError] = useState<string | null>(null);

  const queryKey = ['trips', 'day-proposals', tripId, day.id, filter];

  const {
    data: proposals = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => fetchDayProposalsApi(tripId, day.id, filter),
  });

  const invalidateProposals = () => {
    void queryClient.invalidateQueries({
      queryKey: ['trips', 'day-proposals', tripId, day.id],
    });
  };

  const handleError = (error: unknown) => {
    const message =
      error instanceof ApiClientError
        ? error.code === 'DAY_FINALIZED'
          ? 'Ngày này đang được chốt. Hãy mở khoá ngày trước khi duyệt đề xuất.'
          : error.message
        : 'Không thể xử lý đề xuất lúc này.';
    setPanelError(message);
    toast.error(message);
  };

  const voteMutation = useMutation({
    mutationFn: (params: {
      proposalId: string;
      value: ChangeRequestVoteValue | null;
    }) => voteDayProposalApi(tripId, day.id, params.proposalId, params.value),
    onSuccess: () => {
      setPanelError(null);
      invalidateProposals();
    },
    onError: handleError,
  });

  const approveMutation = useMutation({
    mutationFn: (params: { proposalId: string; reviewNote?: string }) =>
      approveDayProposalApi(
        tripId,
        day.id,
        params.proposalId,
        params.reviewNote,
      ),
    onSuccess: (result) => {
      setPanelError(null);
      onDayApproved(result.day);
      invalidateProposals();
      toast.success('Đã duyệt và áp dụng đề xuất vào lịch trình.');
    },
    onError: handleError,
  });

  const rejectMutation = useMutation({
    mutationFn: (params: { proposalId: string; reviewNote?: string }) =>
      rejectDayProposalApi(
        tripId,
        day.id,
        params.proposalId,
        params.reviewNote,
      ),
    onSuccess: () => {
      setPanelError(null);
      invalidateProposals();
      toast.info('Đã từ chối đề xuất chỉnh sửa.');
    },
    onError: handleError,
  });

  const cancelMutation = useMutation({
    mutationFn: (proposalId: string) =>
      cancelDayProposalApi(tripId, day.id, proposalId),
    onSuccess: () => {
      setPanelError(null);
      invalidateProposals();
      toast.info('Đã huỷ đề xuất chỉnh sửa.');
    },
    onError: handleError,
  });

  const busy =
    voteMutation.isPending ||
    approveMutation.isPending ||
    rejectMutation.isPending ||
    cancelMutation.isPending;

  return (
    <div
      data-testid="day-proposals-panel"
      className="mt-4 rounded-xl border border-[#C2410C]/20 bg-[#FFF7ED]/40 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/8 pb-2.5">
        <div className="flex items-center gap-2">
          <GitPullRequest
            className="h-4 w-4 text-[#C2410C]"
            strokeWidth={1.7}
          />
          <h3 className="text-sm font-semibold text-[#1A1917]">
            Đề xuất & Bình chọn — Ngày {day.dayNumber}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-black/10 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilter('pending')}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                filter === 'pending'
                  ? 'bg-[#1A1917] text-white'
                  : 'text-[#57534E] hover:text-[#1A1917]'
              }`}
            >
              Chờ duyệt
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-[#1A1917] text-white'
                  : 'text-[#57534E] hover:text-[#1A1917]'
              }`}
            >
              Tất cả
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng danh sách đề xuất"
            className="rounded-md p-1 text-[#78716C] hover:bg-black/5 hover:text-[#1A1917]"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>
      </div>

      {panelError ? (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
          <span>{panelError}</span>
        </div>
      ) : null}

      {isLoading ? (
        <p className="py-4 text-xs text-[#78716C]">Đang tải đề xuất...</p>
      ) : isError ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
          <span>Không tải được danh sách đề xuất.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline"
          >
            Thử lại
          </button>
        </div>
      ) : proposals.length === 0 ? (
        <p className="py-4 text-xs text-[#78716C]">
          {filter === 'pending'
            ? 'Không có đề xuất nào đang chờ duyệt cho ngày này.'
            : 'Chưa có đề xuất chỉnh sửa nào cho ngày này.'}
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {proposals.map((proposal) => {
            const statusMeta = STATUS_STYLES[proposal.status];
            const isPending = proposal.status === 'pending';
            const noteValue = reviewNotes[proposal.id] ?? '';

            return (
              <li
                key={proposal.id}
                data-testid="proposal-card"
                className="space-y-2.5 rounded-xl border border-black/8 bg-white p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-[#EFEDE6] px-1.5 py-0.5 text-[11px] font-medium text-[#1A1917]">
                        {ACTION_LABELS[proposal.action]}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="text-xs font-medium text-[#1A1917]">
                        {proposal.proposerName}
                      </span>
                      <span className="font-mono text-[11px] text-[#78716C] tabular-nums">
                        · {formatTimeVi(proposal.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-[#1A1917]">
                      {proposal.summary}
                    </p>
                    {proposal.reason ? (
                      <p className="text-xs text-[#57534E]">
                        Lý do: “{proposal.reason}”
                      </p>
                    ) : null}
                  </div>

                  {proposal.canCancel && !proposal.canApprove ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => cancelMutation.mutate(proposal.id)}
                      aria-label="Huỷ đề xuất"
                      className="inline-flex items-center gap-1 rounded-md border border-black/12 px-2 py-1 text-xs text-[#78716C] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" strokeWidth={1.7} />
                      <span>Huỷ</span>
                    </button>
                  ) : null}
                </div>

                {/* Group voting bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/6 pt-2.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!isPending || busy}
                      aria-label={`Đồng ý đề xuất ${proposal.id}`}
                      onClick={() =>
                        voteMutation.mutate({
                          proposalId: proposal.id,
                          value: proposal.myVote === 'up' ? null : 'up',
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                        proposal.myVote === 'up'
                          ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                          : 'border-black/12 bg-white text-[#57534E] hover:bg-[#F7F6F2]'
                      }`}
                    >
                      <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span className="font-mono tabular-nums">
                        {proposal.upVotes}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={!isPending || busy}
                      aria-label={`Không đồng ý đề xuất ${proposal.id}`}
                      onClick={() =>
                        voteMutation.mutate({
                          proposalId: proposal.id,
                          value: proposal.myVote === 'down' ? null : 'down',
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                        proposal.myVote === 'down'
                          ? 'border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-black/12 bg-white text-[#57534E] hover:bg-[#F7F6F2]'
                      }`}
                    >
                      <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span className="font-mono tabular-nums">
                        {proposal.downVotes}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-[#57534E]">
                    {proposal.approvalPercent !== null ? (
                      <>
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#EFEDE6]">
                          <div
                            className="h-full rounded-full bg-[#15803D]"
                            style={{ width: `${proposal.approvalPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums">
                          {proposal.approvalPercent}% đồng ý (
                          {proposal.totalVotes} phiếu)
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-[#78716C]">
                        Chưa có lượt bình chọn
                      </span>
                    )}
                  </div>
                </div>

                {proposal.canApprove ? (
                  <div className="flex flex-col gap-2 border-t border-black/6 pt-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={500}
                      value={noteValue}
                      onChange={(event) =>
                        setReviewNotes((current) => ({
                          ...current,
                          [proposal.id]: event.target.value,
                        }))
                      }
                      placeholder="Ghi chú duyệt / từ chối (tuỳ chọn)"
                      aria-label="Ghi chú phê duyệt"
                      className="flex-1 rounded-lg border border-black/12 bg-white px-2.5 py-1.5 text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          approveMutation.mutate({
                            proposalId: proposal.id,
                            reviewNote: noteValue,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#166534] disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Duyệt</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          rejectMutation.mutate({
                            proposalId: proposal.id,
                            reviewNote: noteValue,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-[#FEE2E2] disabled:opacity-60"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Từ chối</span>
                      </button>
                    </div>
                  </div>
                ) : proposal.reviewedByName ? (
                  <p className="border-t border-black/6 pt-2 text-[11px] text-[#78716C]">
                    {proposal.status === 'approved'
                      ? `Đã duyệt bởi ${proposal.reviewedByName}`
                      : proposal.status === 'rejected'
                        ? `Từ chối bởi ${proposal.reviewedByName}`
                        : `Huỷ bởi ${proposal.reviewedByName}`}
                    {proposal.reviewNote ? ` — “${proposal.reviewNote}”` : ''}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
