import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { formatDateVi, formatVnd, todayIsoDate } from '../../lib/trip-utils';
import type {
  CreateExpenseInput,
  CreateSettlementInput,
  ExpenseCategory,
  ExpenseSplitInput,
  ExpenseSplitType,
  TripDetail,
  TripExpense,
  UpdateExpenseInput,
} from '../../types/api';
import { useAuth } from '../auth/auth-store';
import {
  ExpenseBudgetOverview,
  ExpenseCategoryIcon,
} from './expense-budget-overview';
import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_CATEGORY_ORDER,
  createExpenseApi,
  createSettlementApi,
  deleteExpenseApi,
  deleteSettlementApi,
  fetchExpenseSummaryApi,
  fetchTripExpensesApi,
  updateExpenseApi,
} from './expenses-api';
import { fetchTripMembersApi } from './sharing-api';
import { updateTripApi } from './trips-api';

const SPLIT_TYPE_LABELS: Record<ExpenseSplitType, string> = {
  equal: 'Chia đều',
  shares: 'Theo tỷ lệ phần',
  exact: 'Số tiền cụ thể',
};

const expenseErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return 'Không thể thực hiện thao tác chia tiền lúc này. Vui lòng thử lại.';
  }
  switch (error.code) {
    case 'EXPENSE_PAYER_MISMATCH':
      return 'Thành viên chỉ có thể ghi nhận khoản chi do chính mình trả.';
    case 'EXPENSE_OWNER_REQUIRED':
      return 'Thành viên chỉ được sửa hoặc xóa khoản chi do chính mình tạo.';
    case 'EXPENSE_SPLIT_MISMATCH':
      return 'Tổng tiền chia từng người chưa khớp với tổng khoản chi.';
    case 'SETTLEMENT_PARTICIPANT_REQUIRED':
      return 'Thành viên chỉ được xác nhận thanh toán liên quan trực tiếp đến mình.';
    default:
      return error.message;
  }
};

export const ExpensesTab = ({ trip }: { trip: TripDetail }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const isMemberRole = trip.role === 'member';
  const expensesKey = useMemo(() => ['trips', 'expenses', trip.id], [trip.id]);
  const summaryKey = useMemo(
    () => ['trips', 'expenses-summary', trip.id],
    [trip.id],
  );

  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [expenseDate, setExpenseDate] = useState(() => todayIsoDate());
  const [paidByInput, setPaidByInput] = useState('');
  const [note, setNote] = useState('');
  const [splitType, setSplitType] = useState<ExpenseSplitType>('equal');
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [shareInputs, setShareInputs] = useState<Record<string, string>>({});
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>(
    'all',
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editCategory, setEditCategory] = useState<ExpenseCategory>('other');
  const [editNote, setEditNote] = useState('');
  const [editVersion, setEditVersion] = useState(1);

  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    data: ledger,
    isLoading: ledgerLoading,
    isError: ledgerError,
    refetch: refetchLedger,
  } = useQuery({
    queryKey: expensesKey,
    queryFn: () => fetchTripExpensesApi(trip.id),
  });

  const {
    data: summary,
    isLoading: summaryLoading,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: summaryKey,
    queryFn: () => fetchExpenseSummaryApi(trip.id),
  });

  const { data: membersData } = useQuery({
    queryKey: ['trips', 'members', trip.id],
    queryFn: () => fetchTripMembersApi(trip.id),
  });

  const members = useMemo(() => membersData?.members ?? [], [membersData]);

  const effectivePaidBy = isMemberRole
    ? (user?.id ?? '')
    : paidByInput || user?.id || members[0]?.userId || '';

  const includedMembers = useMemo(
    () => members.filter((member) => !excludedIds.includes(member.userId)),
    [excludedIds, members],
  );

  const parsedAmount = useMemo(() => {
    const cleaned = amountInput.replace(/[^\d]/g, '');
    const numeric = Number(cleaned);
    return Number.isSafeInteger(numeric) && numeric > 0 ? numeric : 0;
  }, [amountInput]);

  const exactSum = useMemo(
    () =>
      includedMembers.reduce((sum, member) => {
        const raw = (exactInputs[member.userId] ?? '').replace(/[^\d]/g, '');
        const numeric = Number(raw);
        return (
          sum + (Number.isSafeInteger(numeric) && numeric >= 0 ? numeric : 0)
        );
      }, 0),
    [exactInputs, includedMembers],
  );

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: expensesKey });
    void queryClient.invalidateQueries({ queryKey: summaryKey });
  };

  const handleMutationError = (error: unknown) => {
    if (error instanceof ApiClientError && error.status === 409) {
      const versionNote = error.currentVersion
        ? ` (phiên bản hiện tại v${error.currentVersion})`
        : '';
      setConflictMessage(
        `Khoản chi vừa được thành viên khác cập nhật${versionNote}. Tải lại bản mới nhất trước khi chỉnh sửa tiếp.`,
      );
      setErrorMessage(null);
      return;
    }
    setErrorMessage(expenseErrorMessage(error));
  };

  const createExpenseMutation = useMutation({
    mutationFn: (payload: CreateExpenseInput) =>
      createExpenseApi(trip.id, payload),
    onSuccess: () => {
      setTitle('');
      setAmountInput('');
      setNote('');
      setExactInputs({});
      setShareInputs({});
      setErrorMessage(null);
      setConflictMessage(null);
      invalidateAll();
    },
    onError: handleMutationError,
  });

  const updateExpenseMutation = useMutation({
    mutationFn: (params: { expenseId: string; input: UpdateExpenseInput }) =>
      updateExpenseApi(trip.id, params.expenseId, params.input),
    onSuccess: () => {
      setEditingId(null);
      setErrorMessage(null);
      setConflictMessage(null);
      invalidateAll();
    },
    onError: handleMutationError,
  });

  const deleteExpenseMutation = useMutation({
    mutationFn: (expenseId: string) => deleteExpenseApi(trip.id, expenseId),
    onSuccess: () => {
      setErrorMessage(null);
      setConflictMessage(null);
      invalidateAll();
    },
    onError: handleMutationError,
  });

  const createSettlementMutation = useMutation({
    mutationFn: (payload: CreateSettlementInput) =>
      createSettlementApi(trip.id, payload),
    onSuccess: () => {
      setErrorMessage(null);
      setConflictMessage(null);
      invalidateAll();
    },
    onError: handleMutationError,
  });

  const deleteSettlementMutation = useMutation({
    mutationFn: (settlementId: string) =>
      deleteSettlementApi(trip.id, settlementId),
    onSuccess: () => {
      setErrorMessage(null);
      setConflictMessage(null);
      invalidateAll();
    },
    onError: handleMutationError,
  });

  const updateBudgetMutation = useMutation({
    mutationFn: (nextBudgetMinor: number | null) =>
      updateTripApi(trip.id, {
        budgetMinor: nextBudgetMinor,
        expectedVersion: trip.version,
      }),
    onSuccess: (updatedTrip) => {
      setErrorMessage(null);
      setConflictMessage(null);
      queryClient.setQueryData(['trips', 'detail', trip.id], updatedTrip);
      void queryClient.invalidateQueries({ queryKey: summaryKey });
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
    },
    onError: handleMutationError,
  });

  const toggleParticipant = (userId: string) => {
    setExcludedIds((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId],
    );
  };

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!title.trim()) {
      setErrorMessage('Vui lòng nhập tên khoản chi.');
      return;
    }
    if (parsedAmount <= 0) {
      setErrorMessage('Số tiền phải là số nguyên dương (VND).');
      return;
    }
    if (!effectivePaidBy) {
      setErrorMessage('Vui lòng chọn người đã trả tiền.');
      return;
    }
    if (includedMembers.length === 0) {
      setErrorMessage('Cần chọn ít nhất một người tham gia chia khoản chi.');
      return;
    }

    let splits: ExpenseSplitInput[];
    if (splitType === 'equal') {
      splits = includedMembers.map((member) => ({ userId: member.userId }));
    } else if (splitType === 'exact') {
      if (exactSum !== parsedAmount) {
        setErrorMessage(
          `Tổng chia cụ thể (${formatVnd(exactSum)}) chưa khớp tổng chi (${formatVnd(parsedAmount)}).`,
        );
        return;
      }
      splits = includedMembers.map((member) => {
        const raw = (exactInputs[member.userId] ?? '').replace(/[^\d]/g, '');
        return { userId: member.userId, amountMinor: Number(raw) || 0 };
      });
    } else {
      splits = includedMembers.map((member) => {
        const raw = (shareInputs[member.userId] ?? '1').replace(/[^\d]/g, '');
        const share = Math.max(1, Number(raw) || 1);
        return { userId: member.userId, share };
      });
    }

    createExpenseMutation.mutate({
      title: title.trim(),
      amountMinor: parsedAmount,
      category,
      paidBy: effectivePaidBy,
      splitType,
      splits,
      expenseDate,
      note: note.trim() || null,
    });
  };

  const startEditing = (expense: TripExpense) => {
    setEditingId(expense.id);
    setEditTitle(expense.title);
    setEditAmountInput(String(expense.amountMinor));
    setEditCategory(expense.category ?? 'other');
    setEditNote(expense.note ?? '');
    setEditVersion(expense.version);
    setErrorMessage(null);
  };

  const handleEditSubmit = (event: FormEvent, expense: TripExpense) => {
    event.preventDefault();
    const cleaned = editAmountInput.replace(/[^\d]/g, '');
    const nextAmount = Number(cleaned);
    if (
      !editTitle.trim() ||
      !Number.isSafeInteger(nextAmount) ||
      nextAmount <= 0
    ) {
      setErrorMessage('Tên khoản chi và số tiền nguyên dương là bắt buộc.');
      return;
    }

    const input: UpdateExpenseInput = {
      title: editTitle.trim(),
      category: editCategory,
      note: editNote.trim() || null,
      expectedVersion: editVersion,
    };

    if (expense.splitType !== 'exact') {
      input.amountMinor = nextAmount;
    }

    updateExpenseMutation.mutate({ expenseId: expense.id, input });
  };

  const myBalance = summary?.balances.find(
    (entry) => entry.userId === user?.id,
  );
  const expenses = useMemo(() => ledger?.expenses ?? [], [ledger?.expenses]);
  const filteredExpenses = useMemo(
    () =>
      categoryFilter === 'all'
        ? expenses
        : expenses.filter(
            (item) => (item.category ?? 'other') === categoryFilter,
          ),
    [expenses, categoryFilter],
  );
  const settlements = ledger?.settlements ?? [];
  const transfers = summary?.transfers ?? [];
  const balances = summary?.balances ?? [];
  const effectiveBudgetMinor =
    summary?.budgetMinor !== undefined
      ? summary.budgetMinor
      : (trip.budgetMinor ?? null);
  const canEditBudget =
    (trip.role === 'owner' || trip.role === 'editor') &&
    trip.status !== 'completed';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <section className="tb-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span>Tổng chi cả nhóm</span>
            <Receipt
              className="size-4 shrink-0 text-accent"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 font-mono text-2xl leading-[1.2] font-semibold tracking-[-0.015em] text-ink tabular-nums">
            {formatVnd(summary?.totalSpentMinor ?? 0)}
          </p>
          <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
            {summary?.expenseCount ?? 0} khoản chi ·{' '}
            {summary?.settlementCount ?? 0} lần trả nợ
          </p>
        </section>

        <section className="tb-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span>Số dư của bạn</span>
            <Wallet
              className="size-4 shrink-0 text-ink-secondary"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-2 font-mono text-2xl leading-[1.2] font-semibold tracking-[-0.015em] tabular-nums ${
              (myBalance?.netMinor ?? 0) > 0
                ? 'text-success'
                : (myBalance?.netMinor ?? 0) < 0
                  ? 'text-accent'
                  : 'text-ink'
            }`}
          >
            {(myBalance?.netMinor ?? 0) > 0 ? '+' : ''}
            {formatVnd(myBalance?.netMinor ?? 0)}
          </p>
          <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
            {(myBalance?.netMinor ?? 0) > 0
              ? 'Nhóm đang cần chuyển lại cho bạn'
              : (myBalance?.netMinor ?? 0) < 0
                ? 'Bạn cần chuyển thêm cho nhóm'
                : 'Tài khoản của bạn đã cân bằng'}
          </p>
        </section>

        <section className="tb-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span>Lệnh chuyển ít bước nhất</span>
            <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap text-ink-secondary">
              {summary?.algorithm === 'greedy' ? 'Greedy' : 'Tối ưu DP'}
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl leading-[1.2] font-semibold tracking-[-0.015em] text-ink tabular-nums">
            {transfers.length} giao dịch
          </p>
          <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
            {transfers.length === 0
              ? 'Cả nhóm đã thanh toán xong toàn bộ'
              : 'Tính bằng số nguyên VND, không sai số làm tròn'}
          </p>
        </section>
      </div>

      <ExpenseBudgetOverview
        totalSpentMinor={summary?.totalSpentMinor ?? 0}
        budgetMinor={effectiveBudgetMinor}
        memberCount={trip.memberCount}
        canEditBudget={canEditBudget}
        savingBudget={updateBudgetMutation.isPending}
        expenses={expenses}
        serverBreakdown={summary?.categoryBreakdown}
        selectedCategory={categoryFilter}
        onSelectCategory={setCategoryFilter}
        onSaveBudget={async (nextBudget) => {
          await updateBudgetMutation.mutateAsync(nextBudget);
        }}
      />

      {conflictMessage ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent-hover sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{conflictMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setConflictMessage(null);
              void refetchLedger();
              void refetchSummary();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent py-1.5 ps-2.5 pe-3 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <RefreshCw
              className="size-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Tải bản mới nhất</span>
          </button>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs font-medium underline [text-underline-position:from-font] decoration-from-font"
          >
            Đóng
          </button>
        </div>
      ) : null}

      <section className="tb-card rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-black/6 pb-3.5">
          <div className="min-w-0">
            <h2 className="text-base leading-[1.3] font-semibold text-balance text-ink">
              Thêm khoản chi mới
            </h2>
            <p className="mt-1 max-w-[66ch] text-xs leading-normal text-pretty text-ink-muted">
              {isMemberRole
                ? 'Vai trò Thành viên: bạn được tự nhập các khoản chi do chính mình trả tiền.'
                : 'Ghi nhận khoản chi chung và chia đều, chia theo tỷ lệ phần hoặc nhập số tiền cụ thể từng người.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Nội dung chi (vd: Lẩu gà lá é)"
              aria-label="Tên khoản chi"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm md:col-span-2"
            />

            <input
              type="text"
              inputMode="numeric"
              required
              value={amountInput}
              onChange={(event) =>
                setAmountInput(event.target.value.replace(/[^\d]/g, ''))
              }
              placeholder="Số tiền (VND)"
              aria-label="Số tiền VND"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
            />

            <input
              type="date"
              required
              value={expenseDate}
              onChange={(event) => setExpenseDate(event.target.value)}
              aria-label="Ngày chi"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="expense-category"
                className="block text-xs font-medium text-ink-secondary"
              >
                Danh mục
              </label>
              <select
                id="expense-category"
                aria-label="Danh mục chi tiêu"
                value={category}
                onChange={(event) =>
                  setCategory(event.target.value as ExpenseCategory)
                }
                className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
              >
                {EXPENSE_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="expense-payer"
                className="block text-xs font-medium text-ink-secondary"
              >
                Người trả tiền
              </label>
              <select
                id="expense-payer"
                aria-label="Người trả tiền"
                disabled={isMemberRole}
                value={effectivePaidBy}
                onChange={(event) => setPaidByInput(event.target.value)}
                className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none disabled:bg-paper disabled:text-ink-secondary sm:text-sm"
              >
                {members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                    {member.isYou ? ' (Bạn)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="expense-note"
                className="block text-xs font-medium text-ink-secondary"
              >
                Ghi chú (tuỳ chọn)
              </label>
              <input
                id="expense-note"
                type="text"
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Tên quán, số hóa đơn…"
                className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-black/8 bg-paper/65 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-black/5 p-0.5">
                {(['equal', 'shares', 'exact'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={splitType === mode}
                    onClick={() => setSplitType(mode)}
                    className={`rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
                      splitType === mode
                        ? 'bg-surface text-ink shadow-2xs'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {SPLIT_TYPE_LABELS[mode]}
                  </button>
                ))}
              </div>

              {splitType === 'exact' && parsedAmount > 0 ? (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    exactSum === parsedAmount ? 'text-success' : 'text-accent'
                  }`}
                >
                  {exactSum === parsedAmount
                    ? 'Khớp tổng tiền'
                    : exactSum < parsedAmount
                      ? `Còn thiếu ${formatVnd(parsedAmount - exactSum)}`
                      : `Vượt ${formatVnd(exactSum - parsedAmount)}`}
                </span>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((member) => {
                const checked = !excludedIds.includes(member.userId);
                return (
                  <div
                    key={member.userId}
                    className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-black/8 bg-surface px-3 py-2"
                  >
                    <label className="flex min-w-0 cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(member.userId)}
                        className="size-3.5 shrink-0 accent-accent"
                      />
                      <span className="truncate">
                        {member.name}
                        {member.isYou ? ' (Bạn)' : ''}
                      </span>
                    </label>

                    {checked && splitType === 'equal' && parsedAmount > 0 ? (
                      <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
                        ~
                        {formatVnd(
                          Math.floor(
                            parsedAmount / Math.max(1, includedMembers.length),
                          ),
                        )}
                      </span>
                    ) : null}

                    {checked && splitType === 'shares' ? (
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        aria-label={`Phần của ${member.name}`}
                        value={shareInputs[member.userId] ?? '1'}
                        onChange={(event) =>
                          setShareInputs((prev) => ({
                            ...prev,
                            [member.userId]: event.target.value,
                          }))
                        }
                        className="w-16 shrink-0 rounded border border-black/15 px-2 py-1 text-end font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                      />
                    ) : null}

                    {checked && splitType === 'exact' ? (
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Số tiền của ${member.name}`}
                        placeholder="0"
                        value={exactInputs[member.userId] ?? ''}
                        onChange={(event) =>
                          setExactInputs((prev) => ({
                            ...prev,
                            [member.userId]: event.target.value.replace(
                              /[^\d]/g,
                              '',
                            ),
                          }))
                        }
                        className="w-24 shrink-0 rounded border border-black/15 px-2 py-1 text-end font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={createExpenseMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent py-2 ps-3.5 pe-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              <Plus
                className="size-4 shrink-0"
                strokeWidth={2}
                absoluteStrokeWidth
                aria-hidden="true"
              />
              <span>
                {createExpenseMutation.isPending
                  ? 'Đang lưu'
                  : 'Ghi nhận khoản chi'}
              </span>
            </button>
          </div>
        </form>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="min-w-0 space-y-5">
          <section className="tb-card rounded-2xl p-5">
            <h2 className="text-base leading-[1.3] font-semibold text-balance text-ink">
              Đề xuất chuyển tiền tối ưu
            </h2>
            <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
              Số giao dịch tối thiểu để đưa số dư toàn nhóm về 0 ₫.
            </p>

            {summaryLoading ? (
              <p className="mt-4 text-sm text-ink-muted">Đang tính toán…</p>
            ) : transfers.length === 0 ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-black/12 bg-paper/60 p-4 text-xs text-ink-secondary">
                <CheckCircle2
                  className="size-4 shrink-0 text-success"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Không có khoản nợ nào cần chuyển thêm.</span>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {transfers.map((transfer) => {
                  const canSettle =
                    !isMemberRole ||
                    transfer.fromUserId === user?.id ||
                    transfer.toUserId === user?.id;

                  return (
                    <li
                      key={`${transfer.fromUserId}-${transfer.toUserId}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/8 bg-paper/65 p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
                          <span>{transfer.fromUserName}</span>
                          <ArrowRight
                            className="size-3.5 shrink-0 text-ink-muted"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>{transfer.toUserName}</span>
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-semibold text-accent tabular-nums">
                          {formatVnd(transfer.amountMinor)}
                        </p>
                      </div>

                      {canSettle ? (
                        <button
                          type="button"
                          disabled={createSettlementMutation.isPending}
                          onClick={() =>
                            createSettlementMutation.mutate({
                              fromUserId: transfer.fromUserId,
                              toUserId: transfer.toUserId,
                              amountMinor: transfer.amountMinor,
                              note: 'Thanh toán theo đề xuất tối ưu',
                            })
                          }
                          className="shrink-0 rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
                        >
                          Đánh dấu đã trả
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="tb-card rounded-2xl p-5">
            <h2 className="text-base leading-[1.3] font-semibold text-balance text-ink">
              Bảng cân đối từng thành viên
            </h2>

            {balances.length === 0 ? (
              <p className="mt-4 text-xs text-ink-muted">Chưa có dữ liệu.</p>
            ) : (
              <ul className="mt-4 divide-y divide-black/6">
                {balances.map((entry) => (
                  <li
                    key={entry.userId}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {entry.userName}
                        {entry.userId === user?.id ? ' (Bạn)' : ''}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                        Đã chi {formatVnd(entry.paidMinor)} · Phần chia{' '}
                        {formatVnd(entry.owedMinor)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-end font-mono text-sm font-semibold whitespace-nowrap tabular-nums ${
                        entry.netMinor > 0
                          ? 'text-success'
                          : entry.netMinor < 0
                            ? 'text-accent'
                            : 'text-ink-secondary'
                      }`}
                    >
                      {entry.netMinor > 0 ? '+' : ''}
                      {formatVnd(entry.netMinor)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="min-w-0 space-y-5">
          <section className="tb-card rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/6 pb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base leading-[1.3] font-semibold text-ink">
                  Lịch sử khoản chi
                </h2>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {filteredExpenses.length}
                  {categoryFilter !== 'all' ? `/${expenses.length}` : ''} mục
                </span>
              </div>
              {expenses.length > 0 ? (
                <select
                  aria-label="Lọc khoản chi theo danh mục"
                  value={categoryFilter}
                  onChange={(event) =>
                    setCategoryFilter(
                      event.target.value as ExpenseCategory | 'all',
                    )
                  }
                  className="rounded-lg border border-black/15 bg-surface px-2.5 py-1 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                >
                  <option value="all">Tất cả danh mục</option>
                  {EXPENSE_CATEGORY_ORDER.map((cat) => (
                    <option key={cat} value={cat}>
                      {EXPENSE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            {ledgerLoading ? (
              <p className="mt-4 text-sm text-ink-muted">Đang tải…</p>
            ) : ledgerError ? (
              <div className="mt-4 flex items-center gap-3 text-sm text-danger">
                <span>Không tải được danh sách chi tiêu.</span>
                <button
                  type="button"
                  onClick={() => void refetchLedger()}
                  className="underline [text-underline-position:from-font] decoration-from-font"
                >
                  Thử lại
                </button>
              </div>
            ) : filteredExpenses.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-black/12 bg-paper/60 p-8 text-center">
                <p className="text-sm font-medium text-ink">
                  {categoryFilter !== 'all'
                    ? `Không có khoản chi nào thuộc mục ${EXPENSE_CATEGORY_LABELS[categoryFilter]}`
                    : 'Chưa có khoản chi nào'}
                </p>
                <p className="mx-auto mt-1 max-w-[44ch] text-xs leading-normal text-pretty text-ink-muted">
                  {categoryFilter !== 'all'
                    ? 'Chọn danh mục khác hoặc bỏ bộ lọc để xem toàn bộ lịch sử khoản chi'
                    : 'Nhập khoản chi đầu tiên ở phía trên để hệ thống tự động cân đối cho cả nhóm'}
                </p>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-black/6">
                {filteredExpenses.map((expense) => {
                  const isEditing = editingId === expense.id;
                  const expenseCategory = expense.category ?? 'other';
                  if (isEditing) {
                    return (
                      <li
                        key={expense.id}
                        className="py-3.5 first:pt-0 last:pb-0"
                      >
                        <form
                          onSubmit={(event) => handleEditSubmit(event, expense)}
                          className="space-y-2.5"
                        >
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              type="text"
                              required
                              maxLength={160}
                              value={editTitle}
                              onChange={(event) =>
                                setEditTitle(event.target.value)
                              }
                              aria-label="Sửa tên khoản chi"
                              className="rounded-lg border border-black/15 px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                            />
                            <input
                              type="text"
                              inputMode="numeric"
                              disabled={expense.splitType === 'exact'}
                              value={editAmountInput}
                              onChange={(event) =>
                                setEditAmountInput(
                                  event.target.value.replace(/[^\d]/g, ''),
                                )
                              }
                              aria-label="Sửa số tiền"
                              className="rounded-lg border border-black/15 px-2.5 py-1.5 font-mono text-base tabular-nums focus:border-accent focus:outline-none disabled:bg-paper sm:text-sm"
                            />
                            <select
                              aria-label="Sửa danh mục khoản chi"
                              value={editCategory}
                              onChange={(event) =>
                                setEditCategory(
                                  event.target.value as ExpenseCategory,
                                )
                              }
                              className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                            >
                              {EXPENSE_CATEGORY_ORDER.map((cat) => (
                                <option key={cat} value={cat}>
                                  {EXPENSE_CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            type="text"
                            maxLength={500}
                            value={editNote}
                            onChange={(event) =>
                              setEditNote(event.target.value)
                            }
                            placeholder="Ghi chú"
                            aria-label="Sửa ghi chú"
                            className="w-full rounded-lg border border-black/15 px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={updateExpenseMutation.isPending}
                              className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
                            >
                              Lưu thay đổi
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Hủy sửa khoản chi"
                              className="rounded-lg border border-black/12 p-1.5 text-ink-secondary hover:bg-paper"
                            >
                              <X
                                className="size-3.5 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </form>
                      </li>
                    );
                  }

                  return (
                    <li
                      key={expense.id}
                      className="flex items-start justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-medium break-words text-ink">
                            {expense.title}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-subtle px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-ink-secondary">
                            <ExpenseCategoryIcon
                              category={expenseCategory}
                              className="size-3 shrink-0 text-ink-muted"
                            />
                            {EXPENSE_CATEGORY_LABELS[expenseCategory]}
                          </span>
                          <span className="shrink-0 rounded-md bg-paper px-1.5 py-0.5 text-[11px] whitespace-nowrap text-ink-muted">
                            {SPLIT_TYPE_LABELS[expense.splitType]}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-ink-muted">
                          <span className="font-medium text-ink-secondary">
                            {expense.paidByName}
                          </span>{' '}
                          đã trả ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatDateVi(expense.expenseDate)}
                          </span>{' '}
                          · Chia cho {expense.splits.length} người
                        </p>

                        {expense.note ? (
                          <p className="mt-1 text-xs leading-normal text-pretty break-words text-ink-muted">
                            {expense.note}
                          </p>
                        ) : null}

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {expense.splits.map((split) => (
                            <span
                              key={split.userId}
                              className="rounded bg-paper px-2 py-0.5 font-mono text-[11px] text-ink-secondary tabular-nums"
                            >
                              {split.userName}: {formatVnd(split.amountMinor)}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <span className="text-end font-mono text-sm font-semibold whitespace-nowrap text-ink tabular-nums">
                          {formatVnd(expense.amountMinor)}
                        </span>
                        {expense.canEdit ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditing(expense)}
                              aria-label={`Sửa ${expense.title}`}
                              className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-paper hover:text-ink"
                            >
                              <Pencil
                                className="size-3.5 shrink-0"
                                strokeWidth={1.6}
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              disabled={deleteExpenseMutation.isPending}
                              onClick={() =>
                                deleteExpenseMutation.mutate(expense.id)
                              }
                              aria-label={`Xóa ${expense.title}`}
                              className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger"
                            >
                              <Trash2
                                className="size-3.5 shrink-0"
                                strokeWidth={1.6}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {settlements.length > 0 ? (
            <section className="tb-card rounded-2xl p-5">
              <div className="flex items-center justify-between border-b border-black/6 pb-3">
                <h2 className="text-base leading-[1.3] font-semibold text-ink">
                  Lịch sử đã thanh toán
                </h2>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {settlements.length} giao dịch
                </span>
              </div>

              <ul className="mt-4 divide-y divide-black/6">
                {settlements.map((settlement) => (
                  <li
                    key={settlement.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink">
                        <span className="font-medium">
                          {settlement.fromUserName}
                        </span>
                        <ArrowRight
                          className="size-3.5 shrink-0 text-ink-muted"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="font-medium">
                          {settlement.toUserName}
                        </span>
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        <span className="font-mono tabular-nums">
                          {formatDateVi(settlement.settledAt.slice(0, 10))}
                        </span>
                        {settlement.note ? ` · ${settlement.note}` : ''}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-end font-mono text-sm font-semibold whitespace-nowrap text-success tabular-nums">
                        {formatVnd(settlement.amountMinor)}
                      </span>
                      {settlement.canDelete ? (
                        <button
                          type="button"
                          disabled={deleteSettlementMutation.isPending}
                          onClick={() =>
                            deleteSettlementMutation.mutate(settlement.id)
                          }
                          aria-label={`Hoàn tác thanh toán ${settlement.id}`}
                          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2
                            className="size-3.5 shrink-0"
                            strokeWidth={1.6}
                            aria-hidden="true"
                          />
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
};
