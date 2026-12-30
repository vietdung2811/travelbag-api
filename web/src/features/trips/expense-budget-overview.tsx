import {
  AlertTriangle,
  BedDouble,
  Car,
  Pencil,
  PieChart,
  ShoppingBag,
  Tag,
  Ticket,
  Utensils,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { formatVnd } from '../../lib/trip-utils';
import type {
  ExpenseCategory,
  ExpenseCategoryBreakdown,
  TripExpense,
} from '../../types/api';
import { EXPENSE_CATEGORY_LABELS } from './expenses-api';

export const ExpenseCategoryIcon = ({
  category,
  className = 'size-3.5 shrink-0',
}: {
  category: ExpenseCategory;
  className?: string;
}) => {
  switch (category) {
    case 'food':
      return (
        <Utensils
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'transport':
      return (
        <Car
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'lodging':
      return (
        <BedDouble
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'tickets':
      return (
        <Ticket
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'shopping':
      return (
        <ShoppingBag
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    default:
      return (
        <Tag
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
  }
};

const computeClientBreakdown = (
  expenses: TripExpense[],
): ExpenseCategoryBreakdown[] => {
  const total = expenses.reduce((sum, item) => sum + item.amountMinor, 0);
  const byCategory = new Map<
    ExpenseCategory,
    { amountMinor: number; count: number }
  >();
  for (const item of expenses) {
    const cat = item.category ?? 'other';
    const current = byCategory.get(cat) ?? { amountMinor: 0, count: 0 };
    current.amountMinor += item.amountMinor;
    current.count += 1;
    byCategory.set(cat, current);
  }
  return Array.from(byCategory.entries())
    .map(([category, stats]) => ({
      category,
      amountMinor: stats.amountMinor,
      count: stats.count,
      percentage:
        total > 0 ? Math.round((stats.amountMinor / total) * 1000) / 10 : 0,
    }))
    .sort(
      (left, right) =>
        right.amountMinor - left.amountMinor ||
        left.category.localeCompare(right.category),
    );
};

export const ExpenseBudgetOverview = ({
  totalSpentMinor,
  budgetMinor,
  memberCount,
  canEditBudget,
  savingBudget,
  expenses,
  serverBreakdown,
  selectedCategory,
  onSelectCategory,
  onSaveBudget,
}: {
  totalSpentMinor: number;
  budgetMinor: number | null;
  memberCount: number;
  canEditBudget: boolean;
  savingBudget: boolean;
  expenses: TripExpense[];
  serverBreakdown?: ExpenseCategoryBreakdown[];
  selectedCategory: ExpenseCategory | 'all';
  onSelectCategory: (category: ExpenseCategory | 'all') => void;
  onSaveBudget: (nextBudgetMinor: number | null) => Promise<void>;
}) => {
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const breakdown = useMemo(
    () =>
      Array.isArray(serverBreakdown)
        ? serverBreakdown
        : computeClientBreakdown(expenses),
    [serverBreakdown, expenses],
  );

  const openBudgetEditor = () => {
    setBudgetInput(budgetMinor ? String(budgetMinor) : '');
    setBudgetError(null);
    setEditingBudget(true);
  };

  const handleBudgetSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBudgetError(null);
    const cleaned = budgetInput.replace(/[^\d]/g, '');
    if (!cleaned) {
      await onSaveBudget(null);
      setEditingBudget(false);
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      setBudgetError('Ngân sách phải là số nguyên dương (VND).');
      return;
    }
    try {
      await onSaveBudget(parsed);
      setEditingBudget(false);
    } catch {
      setBudgetError('Không thể lưu ngân sách lúc này.');
    }
  };

  const percentUsed =
    budgetMinor && budgetMinor > 0
      ? Math.round((totalSpentMinor / budgetMinor) * 1000) / 10
      : 0;
  const barWidth = Math.min(100, Math.max(0, percentUsed));
  const isOverBudget = Boolean(budgetMinor && totalSpentMinor > budgetMinor);
  const isNearBudget = Boolean(
    budgetMinor && !isOverBudget && percentUsed >= 80,
  );
  const diffMinor = budgetMinor ? Math.abs(budgetMinor - totalSpentMinor) : 0;
  const perPersonBudget =
    budgetMinor && memberCount > 0
      ? Math.round(budgetMinor / memberCount)
      : null;

  const progressBarTone = isOverBudget
    ? 'bg-danger'
    : isNearBudget
      ? 'bg-warning'
      : 'bg-accent';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <section
        data-testid="trip-budget-card"
        className="tb-card flex min-w-0 flex-col justify-between rounded-2xl p-5"
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base leading-[1.3] font-semibold text-ink">
              Ngân sách chuyến đi
            </h2>
            {canEditBudget && !editingBudget ? (
              <button
                type="button"
                onClick={openBudgetEditor}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink"
              >
                <Pencil
                  className="size-3 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{budgetMinor ? 'Đổi ngân sách' : 'Đặt ngân sách'}</span>
              </button>
            ) : null}
          </div>

          {editingBudget ? (
            <form onSubmit={handleBudgetSubmit} className="mt-3 space-y-2.5">
              <div>
                <label
                  htmlFor="trip-budget-input"
                  className="block text-xs text-ink-secondary"
                >
                  Hạn mức tổng cho cả nhóm (VND)
                </label>
                <input
                  id="trip-budget-input"
                  type="text"
                  inputMode="numeric"
                  aria-label="Ngân sách chuyến đi (VND)"
                  placeholder="Ví dụ: 5000000"
                  value={budgetInput}
                  onChange={(event) => {
                    setBudgetInput(event.target.value.replace(/[^\d]/g, ''));
                    setBudgetError(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
                />
              </div>

              {budgetError ? (
                <p role="alert" className="text-xs text-danger">
                  {budgetError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                {budgetMinor ? (
                  <button
                    type="button"
                    disabled={savingBudget}
                    onClick={() => {
                      void onSaveBudget(null).then(() =>
                        setEditingBudget(false),
                      );
                    }}
                    className="text-xs font-medium text-danger hover:underline"
                  >
                    Xoá hạn mức
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingBudget(false)}
                    className="rounded-lg border border-black/12 bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-paper"
                  >
                    Huỷ
                  </button>
                  <button
                    type="submit"
                    disabled={savingBudget}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {savingBudget ? 'Đang lưu…' : 'Lưu ngân sách'}
                  </button>
                </div>
              </div>
            </form>
          ) : budgetMinor ? (
            <div className="mt-3.5 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-mono text-lg leading-tight font-semibold text-ink tabular-nums">
                  {formatVnd(totalSpentMinor)}{' '}
                  <span className="text-xs font-normal text-ink-muted">
                    / {formatVnd(budgetMinor)}
                  </span>
                </p>
                <span
                  data-testid="budget-usage-percent"
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    isOverBudget
                      ? 'text-danger'
                      : isNearBudget
                        ? 'text-warning'
                        : 'text-ink-secondary'
                  }`}
                >
                  {percentUsed}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Tiến độ sử dụng ngân sách"
                aria-valuenow={Math.round(percentUsed)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full overflow-hidden rounded-full bg-subtle"
              >
                <div
                  className={`h-full rounded-full ${progressBarTone}`}
                  style={{ width: `${barWidth}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                {isOverBudget ? (
                  <span
                    data-testid="budget-status-alert"
                    className="inline-flex items-center gap-1.5 font-medium text-danger"
                  >
                    <AlertTriangle
                      className="size-3.5 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      Vượt ngân sách {formatVnd(diffMinor)}
                    </span>
                  </span>
                ) : isNearBudget ? (
                  <span
                    data-testid="budget-status-alert"
                    className="inline-flex items-center gap-1.5 font-medium text-warning"
                  >
                    <AlertTriangle
                      className="size-3.5 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      Sắp chạm ngưỡng · còn {formatVnd(diffMinor)}
                    </span>
                  </span>
                ) : (
                  <span className="text-ink-secondary tabular-nums">
                    Còn lại{' '}
                    <span className="font-mono font-medium text-ink">
                      {formatVnd(diffMinor)}
                    </span>
                  </span>
                )}

                {perPersonBudget ? (
                  <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                    ~{formatVnd(perPersonBudget)} / người
                  </span>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="mt-3.5 rounded-xl border border-dashed border-black/12 bg-paper/60 px-4 py-4">
              <p className="text-xs leading-normal text-pretty text-ink-secondary">
                {canEditBudget
                  ? 'Đặt hạn mức ngân sách chung để theo dõi tiến độ chi tiêu và nhận cảnh báo khi sắp vượt mức'
                  : 'Chủ chuyến đi hoặc biên tập viên chưa đặt hạn mức ngân sách cho chuyến đi này'}
              </p>
            </div>
          )}
        </div>
      </section>

      <section
        data-testid="expense-category-breakdown"
        className="tb-card min-w-0 rounded-2xl p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PieChart
              className="size-4 shrink-0 text-ink-muted"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <h2 className="text-base leading-[1.3] font-semibold text-ink">
              Phân bổ theo danh mục
            </h2>
          </div>
          {selectedCategory !== 'all' ? (
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-hover"
            >
              <X className="size-3 shrink-0" strokeWidth={1.75} />
              <span>Bỏ lọc</span>
            </button>
          ) : null}
        </div>

        {breakdown.length === 0 ? (
          <p className="mt-3.5 text-xs text-ink-muted">
            Tỷ trọng chi tiêu theo từng nhóm (Ăn uống, Di chuyển, Lưu trú…) sẽ
            hiển thị tại đây khi có khoản chi
          </p>
        ) : (
          <ul className="mt-3.5 space-y-2">
            {breakdown.map((entry, index) => {
              const isSelected = selectedCategory === entry.category;
              const isTop = index === 0;
              return (
                <li key={entry.category}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      onSelectCategory(isSelected ? 'all' : entry.category)
                    }
                    className={`w-full rounded-xl px-2.5 py-2 text-start transition-colors ${
                      isSelected ? 'bg-accent-soft/75' : 'hover:bg-paper'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
                        <ExpenseCategoryIcon
                          category={entry.category}
                          className={`size-3.5 shrink-0 ${
                            isTop || isSelected
                              ? 'text-accent'
                              : 'text-ink-muted'
                          }`}
                        />
                        <span className="truncate">
                          {EXPENSE_CATEGORY_LABELS[entry.category]}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-normal text-ink-muted tabular-nums">
                          ({entry.count})
                        </span>
                      </span>
                      <span className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                        <span className="font-medium text-ink">
                          {formatVnd(entry.amountMinor)}
                        </span>
                        <span className="w-10 text-end text-[11px] text-ink-muted">
                          {entry.percentage}%
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        className={`h-full rounded-full ${
                          isTop || isSelected ? 'bg-accent' : 'bg-ink/25'
                        }`}
                        style={{
                          width: `${Math.max(2, Math.min(100, entry.percentage))}%`,
                        }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
