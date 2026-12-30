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
    className: 'bg-accent-soft text-accent-hover',
  },
  approved: {
    label: 'Đã duyệt',
    className: 'bg-success-soft text-success',
  },
  rejected: {
    label: 'Từ chối',
    className: 'bg-danger-soft text-danger',
  },
  cancelled: {
    label: 'Đã huỷ',
    className: 'bg-subtle text-ink-secondary',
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
      className="tb-card rounded-2xl border-accent/25 bg-accent-soft/35 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/8 pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <GitPullRequest
            className="size-4 shrink-0 text-accent"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <h3 className="truncate text-sm font-semibold text-ink">
            Đề xuất & Bình chọn — Ngày {day.dayNumber}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex rounded-lg bg-black/5 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilter('pending')}
              className={`rounded-[6px] px-2 py-0.5 font-medium transition-colors ${
                filter === 'pending'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Chờ duyệt
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-[6px] px-2 py-0.5 font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Tất cả
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng danh sách đề xuất"
            className="rounded-md p-1 text-ink-muted hover:bg-black/5 hover:text-ink"
          >
            <X
              className="size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {panelError ? (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger"
        >
          <AlertCircle
            className="size-3.5 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{panelError}</span>
        </div>
      ) : null}

      {isLoading ? (
        <p className="py-4 text-xs text-ink-muted">Đang tải đề xuất…</p>
      ) : isError ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger">
          <span>Không tải được danh sách đề xuất.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline [text-underline-position:from-font] decoration-from-font"
          >
            Thử lại
          </button>
        </div>
      ) : proposals.length === 0 ? (
        <p className="py-4 text-xs text-ink-muted">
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
                className="tb-card space-y-2.5 rounded-xl p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-subtle px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-ink">
                        {ACTION_LABELS[proposal.action]}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span className="text-xs font-medium text-ink">
                        {proposal.proposerName}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                        · {formatTimeVi(proposal.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm leading-snug font-medium text-pretty break-words text-ink">
                      {proposal.summary}
                    </p>
                    {proposal.reason ? (
                      <p className="text-xs leading-normal text-pretty break-words text-ink-secondary">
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
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-black/12 px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                    >
                      <Trash2
                        className="size-3 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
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
                          ? 'border-success bg-success-soft text-success'
                          : 'border-black/12 bg-surface text-ink-secondary hover:bg-paper'
                      }`}
                    >
                      <ThumbsUp
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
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
                          ? 'border-danger bg-danger-soft text-danger'
                          : 'border-black/12 bg-surface text-ink-secondary hover:bg-paper'
                      }`}
                    >
                      <ThumbsDown
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="font-mono tabular-nums">
                        {proposal.downVotes}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-ink-secondary">
                    {proposal.approvalPercent !== null ? (
                      <>
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-subtle">
                          <div
                            className="h-full w-full origin-left rounded-full bg-success transition-transform duration-200 ease-out"
                            style={{
                              transform: `scaleX(${Math.min(1, Math.max(0, proposal.approvalPercent / 100))})`,
                            }}
                          />
                        </div>
                        <span className="font-mono text-[11px] tabular-nums">
                          {proposal.approvalPercent}% đồng ý (
                          {proposal.totalVotes} phiếu)
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-ink-muted">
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
                      className="min-w-0 flex-1 rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-xs"
                    />
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          approveMutation.mutate({
                            proposalId: proposal.id,
                            reviewNote: noteValue,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-success py-1.5 ps-2.5 pe-3 text-xs font-medium text-white transition-colors hover:bg-success/90 disabled:opacity-60"
                      >
                        <Check
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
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
                        className="inline-flex items-center gap-1 rounded-lg border border-danger/30 bg-danger-soft py-1.5 ps-2.5 pe-3 text-xs font-medium text-danger transition-colors hover:bg-danger/15 disabled:opacity-60"
                      >
                        <X
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>Từ chối</span>
                      </button>
                    </div>
                  </div>
                ) : proposal.reviewedByName ? (
                  <p className="border-t border-black/6 pt-2 text-[11px] text-ink-muted">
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
