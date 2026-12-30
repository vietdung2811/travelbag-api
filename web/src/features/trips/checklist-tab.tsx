import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  ClipboardList,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { fetchWithOfflineFallback } from '../../lib/offline-cache';
import type {
  ChecklistCategory,
  ChecklistItem,
  TripDetail,
  UpdateChecklistItemInput,
} from '../../types/api';
import { useAuth } from '../auth/auth-store';
import {
  createChecklistItemApi,
  deleteChecklistItemApi,
  fetchTripChecklistApi,
  updateChecklistItemApi,
} from './checklist-api';
import { fetchTripMembersApi } from './sharing-api';

type ViewFilter = 'all' | 'mine' | 'unchecked';

const CATEGORY_ORDER: ChecklistCategory[] = [
  'documents',
  'clothing',
  'health',
  'shared',
  'other',
];

const CATEGORY_LABELS: Record<ChecklistCategory, string> = {
  documents: 'Giấy tờ & vé',
  clothing: 'Trang phục',
  health: 'Sức khỏe & cá nhân',
  shared: 'Đồ dùng chung',
  other: 'Khác',
};

const MIN_QUANTITY = 1;
const MAX_QUANTITY = 999;

const validateChecklistQuantity = (
  raw: string,
): { value: number | null; error: string | null } => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: null, error: 'Vui lòng nhập số lượng.' };
  }
  if (/^-?\d+[.,]\d+$/.test(trimmed)) {
    return { value: null, error: 'Số lượng phải là số nguyên.' };
  }
  if (!/^-?\d+$/.test(trimmed)) {
    return { value: null, error: 'Số lượng chỉ được chứa chữ số.' };
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < MIN_QUANTITY || parsed > MAX_QUANTITY) {
    return {
      value: null,
      error: `Số lượng phải từ ${MIN_QUANTITY} đến ${MAX_QUANTITY}.`,
    };
  }
  return { value: parsed, error: null };
};

const checklistErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return 'Không thể cập nhật checklist lúc này. Vui lòng thử lại.';
  }
  switch (error.code) {
    case 'CHECKLIST_ASSIGNEE_REQUIRED':
      return 'Bạn chỉ có thể đánh dấu hoàn thành các mục được giao cho chính mình.';
    case 'TRIP_EDIT_FORBIDDEN':
      return 'Chỉ chủ chuyến đi hoặc biên tập viên mới được chỉnh sửa chi tiết mục checklist.';
    case 'CHECKLIST_ASSIGNEE_NOT_MEMBER':
      return 'Người được giao không còn là thành viên của chuyến đi.';
    default:
      return error.message;
  }
};

export const ChecklistTab = ({ trip }: { trip: TripDetail }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const canManage = trip.role === 'owner' || trip.role === 'editor';
  const checklistKey = useMemo(
    () => ['trips', 'checklist', trip.id],
    [trip.id],
  );

  const [viewFilter, setViewFilter] = useState<ViewFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<
    ChecklistCategory | 'all'
  >('all');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<ChecklistCategory>('shared');
  const [newQuantityInput, setNewQuantityInput] = useState('1');
  const [newAssigneeId, setNewAssigneeId] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<ChecklistCategory>('other');
  const [editQuantityInput, setEditQuantityInput] = useState('1');
  const [editAssigneeId, setEditAssigneeId] = useState('');
  const [editVersion, setEditVersion] = useState(1);

  const newQuantityValidation = useMemo(
    () => validateChecklistQuantity(newQuantityInput),
    [newQuantityInput],
  );
  const editQuantityValidation = useMemo(
    () => validateChecklistQuantity(editQuantityInput),
    [editQuantityInput],
  );

  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    data: checklist,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: checklistKey,
    queryFn: () =>
      fetchWithOfflineFallback(user?.id, `trip-checklist:${trip.id}`, () =>
        fetchTripChecklistApi(trip.id),
      ),
  });

  const { data: membersData } = useQuery({
    queryKey: ['trips', 'members', trip.id],
    queryFn: () => fetchTripMembersApi(trip.id),
  });

  const members = membersData?.members ?? [];

  const handleMutationError = (error: unknown) => {
    if (error instanceof ApiClientError && error.status === 409) {
      const versionNote = error.currentVersion
        ? ` (phiên bản hiện tại v${error.currentVersion})`
        : '';
      setConflictMessage(
        `Mục checklist vừa được thành viên khác cập nhật${versionNote}. Tải lại bản mới nhất để tránh ghi đè dữ liệu.`,
      );
      setErrorMessage(null);
      return;
    }
    setErrorMessage(checklistErrorMessage(error));
  };

  const createMutation = useMutation({
    mutationFn: (quantity: number) =>
      createChecklistItemApi(trip.id, {
        title: newTitle.trim(),
        category: newCategory,
        quantity,
        assigneeId: newAssigneeId || null,
      }),
    onSuccess: () => {
      setNewTitle('');
      setNewQuantityInput('1');
      setErrorMessage(null);
      setConflictMessage(null);
      void queryClient.invalidateQueries({ queryKey: checklistKey });
    },
    onError: handleMutationError,
  });

  const updateMutation = useMutation({
    mutationFn: (params: { itemId: string; input: UpdateChecklistItemInput }) =>
      updateChecklistItemApi(trip.id, params.itemId, params.input),
    onSuccess: () => {
      setEditingId(null);
      setErrorMessage(null);
      setConflictMessage(null);
      void queryClient.invalidateQueries({ queryKey: checklistKey });
    },
    onError: handleMutationError,
  });

  const deleteMutation = useMutation({
    mutationFn: (itemId: string) => deleteChecklistItemApi(trip.id, itemId),
    onSuccess: () => {
      setErrorMessage(null);
      setConflictMessage(null);
      void queryClient.invalidateQueries({ queryKey: checklistKey });
    },
    onError: handleMutationError,
  });

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!newTitle.trim() || newQuantityValidation.value === null) {
      return;
    }
    setErrorMessage(null);
    createMutation.mutate(newQuantityValidation.value);
  };

  const startEditing = (item: ChecklistItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditCategory(item.category);
    setEditQuantityInput(String(item.quantity));
    setEditAssigneeId(item.assigneeId ?? '');
    setEditVersion(item.version);
    setErrorMessage(null);
  };

  const handleEditSubmit = (event: FormEvent, itemId: string) => {
    event.preventDefault();
    if (!editTitle.trim() || editQuantityValidation.value === null) {
      return;
    }
    updateMutation.mutate({
      itemId,
      input: {
        title: editTitle.trim(),
        category: editCategory,
        quantity: editQuantityValidation.value,
        assigneeId: editAssigneeId || null,
        expectedVersion: editVersion,
      },
    });
  };

  const items = useMemo(() => checklist?.items ?? [], [checklist]);
  const summary = checklist?.summary ?? {
    total: 0,
    checked: 0,
    assignedToMe: 0,
    uncheckedAssignedToMe: 0,
  };

  const progressPercent =
    summary.total > 0 ? Math.round((summary.checked / summary.total) * 100) : 0;

  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        if (viewFilter === 'mine' && item.assigneeId !== user?.id) {
          return false;
        }
        if (viewFilter === 'unchecked' && item.checked) {
          return false;
        }
        if (categoryFilter !== 'all' && item.category !== categoryFilter) {
          return false;
        }
        return true;
      }),
    [categoryFilter, items, user?.id, viewFilter],
  );

  const groupedItems = useMemo(() => {
    const groups: Array<{
      category: ChecklistCategory;
      items: ChecklistItem[];
    }> = [];
    for (const category of CATEGORY_ORDER) {
      const matched = filteredItems.filter(
        (item) => item.category === category,
      );
      if (matched.length > 0) {
        groups.push({ category, items: matched });
      }
    }
    return groups;
  }, [filteredItems]);

  return (
    <div className="space-y-5">
      <section className="tb-card rounded-2xl p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ClipboardList
                className="size-4 shrink-0 text-accent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="text-base leading-[1.3] font-semibold text-balance text-ink">
                Danh sách đồ chuẩn bị chung
              </h2>
            </div>
            <p className="mt-1 max-w-[66ch] text-xs leading-normal text-pretty text-ink-muted">
              {canManage
                ? 'Thêm đồ cần mang, phân công cho từng thành viên và theo dõi tiến độ chuẩn bị của cả nhóm.'
                : 'Vai trò Chỉ xem lịch trình: bạn có thể tick hoàn thành các mục được giao cho chính mình.'}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="text-end">
              <p className="font-mono text-sm font-semibold text-ink tabular-nums">
                {summary.checked}/{summary.total} mục
              </p>
              <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                {progressPercent}% hoàn tất
              </p>
            </div>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-subtle">
              <div
                className="h-full w-full origin-left rounded-full bg-success transition-transform duration-200 ease-out"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, progressPercent / 100))})`,
                }}
              />
            </div>
          </div>
        </div>

        {canManage ? (
          <form
            onSubmit={handleCreateSubmit}
            noValidate
            className="mt-5 border-t border-black/6 pt-4"
          >
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,0.55fr)_minmax(0,1fr)_auto]">
              <input
                type="text"
                required
                maxLength={160}
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder="Tên vật dụng (vd: Sạc dự phòng, Hộ chiếu…)"
                aria-label="Tên vật dụng"
                className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
              />

              <select
                aria-label="Nhóm vật dụng"
                value={newCategory}
                onChange={(event) =>
                  setNewCategory(event.target.value as ChecklistCategory)
                }
                className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
              >
                {CATEGORY_ORDER.map((category) => (
                  <option key={category} value={category}>
                    {CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>

              <input
                type="text"
                inputMode="numeric"
                value={newQuantityInput}
                onChange={(event) => setNewQuantityInput(event.target.value)}
                aria-label="Số lượng"
                aria-invalid={Boolean(newQuantityValidation.error)}
                className={`rounded-lg border bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums focus:outline-none sm:text-sm ${
                  newQuantityValidation.error
                    ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/20'
                    : 'border-black/15 focus:border-accent'
                }`}
              />

              <select
                aria-label="Người phụ trách"
                value={newAssigneeId}
                onChange={(event) => setNewAssigneeId(event.target.value)}
                className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
              >
                <option value="">Chưa giao ai</option>
                {members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                    {member.isYou ? ' (Bạn)' : ''}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={
                  createMutation.isPending ||
                  Boolean(newQuantityValidation.error)
                }
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent py-2 ps-3.5 pe-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Plus
                  className="size-4 shrink-0"
                  strokeWidth={2}
                  absoluteStrokeWidth
                  aria-hidden="true"
                />
                <span>Thêm</span>
              </button>
            </div>
            {newQuantityValidation.error ? (
              <p
                role="alert"
                data-testid="new-quantity-error"
                className="mt-1.5 text-xs text-danger"
              >
                {newQuantityValidation.error}
              </p>
            ) : null}
          </form>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/6 pt-4">
          <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-black/5 p-0.5">
            {(
              [
                { id: 'all', label: `Tất cả (${summary.total})` },
                {
                  id: 'mine',
                  label: `Việc của tôi (${summary.assignedToMe})`,
                },
                {
                  id: 'unchecked',
                  label: `Chưa xong (${summary.total - summary.checked})`,
                },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={viewFilter === option.id}
                onClick={() => setViewFilter(option.id)}
                className={`rounded-[6px] px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                  viewFilter === option.id
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Lọc theo nhóm"
            value={categoryFilter}
            onChange={(event) =>
              setCategoryFilter(event.target.value as ChecklistCategory | 'all')
            }
            className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
          >
            <option value="all">Tất cả nhóm đồ</option>
            {CATEGORY_ORDER.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>
      </section>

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
              void refetch();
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

      {isLoading ? (
        <div className="tb-card rounded-2xl p-6 text-sm text-ink-muted">
          Đang tải danh sách đồ chuẩn bị
        </div>
      ) : isError ? (
        <div className="flex items-center gap-3 rounded-2xl border border-danger/20 bg-danger-soft p-5 text-sm text-danger">
          <span>Không tải được checklist.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline [text-underline-position:from-font] decoration-from-font"
          >
            Thử lại
          </button>
        </div>
      ) : groupedItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 bg-surface p-10 text-center">
          <p className="text-sm font-medium text-ink">
            {items.length === 0
              ? 'Chưa có vật dụng nào trong checklist'
              : 'Không có mục nào khớp bộ lọc hiện tại'}
          </p>
          <p className="mx-auto mt-1 max-w-[48ch] text-xs leading-normal text-pretty text-ink-muted">
            {items.length === 0
              ? canManage
                ? 'Thêm vật dụng đầu tiên ở khung phía trên để phân công cho cả nhóm.'
                : 'Chủ chuyến đi hoặc biên tập viên chưa thêm mục checklist nào.'
              : 'Thử chuyển về bộ lọc Tất cả để xem đầy đủ danh sách.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedItems.map((group) => (
            <section key={group.category} className="tb-card rounded-2xl p-5">
              <div className="flex items-center justify-between border-b border-black/6 pb-2.5">
                <h3 className="text-sm font-semibold text-ink">
                  {CATEGORY_LABELS[group.category]}
                </h3>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {group.items.filter((item) => item.checked).length}/
                  {group.items.length}
                </span>
              </div>

              <ul className="mt-3 divide-y divide-black/6">
                {group.items.map((item) => {
                  const assignedToMe =
                    Boolean(user?.id) && item.assigneeId === user?.id;
                  const canToggle = canManage || assignedToMe;
                  const isEditing = editingId === item.id;

                  if (isEditing) {
                    return (
                      <li key={item.id} className="py-3 first:pt-0 last:pb-0">
                        <form
                          onSubmit={(event) => handleEditSubmit(event, item.id)}
                          noValidate
                          className="space-y-1.5"
                        >
                          <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.55fr)_minmax(0,1fr)_auto]">
                            <input
                              type="text"
                              required
                              maxLength={160}
                              value={editTitle}
                              onChange={(event) =>
                                setEditTitle(event.target.value)
                              }
                              aria-label="Sửa tên vật dụng"
                              className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                            />
                            <select
                              aria-label="Sửa nhóm vật dụng"
                              value={editCategory}
                              onChange={(event) =>
                                setEditCategory(
                                  event.target.value as ChecklistCategory,
                                )
                              }
                              className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                            >
                              {CATEGORY_ORDER.map((category) => (
                                <option key={category} value={category}>
                                  {CATEGORY_LABELS[category]}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={editQuantityInput}
                              onChange={(event) =>
                                setEditQuantityInput(event.target.value)
                              }
                              aria-label="Sửa số lượng"
                              aria-invalid={Boolean(
                                editQuantityValidation.error,
                              )}
                              className={`rounded-lg border bg-surface px-2.5 py-1.5 font-mono text-base text-ink tabular-nums focus:outline-none sm:text-xs ${
                                editQuantityValidation.error
                                  ? 'border-danger focus:border-danger'
                                  : 'border-black/15 focus:border-accent'
                              }`}
                            />
                            <select
                              aria-label="Sửa người phụ trách"
                              value={editAssigneeId}
                              onChange={(event) =>
                                setEditAssigneeId(event.target.value)
                              }
                              className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                            >
                              <option value="">Chưa giao ai</option>
                              {members.map((member) => (
                                <option
                                  key={member.userId}
                                  value={member.userId}
                                >
                                  {member.name}
                                  {member.isYou ? ' (Bạn)' : ''}
                                </option>
                              ))}
                            </select>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="submit"
                                disabled={
                                  updateMutation.isPending ||
                                  Boolean(editQuantityValidation.error)
                                }
                                className="rounded-lg bg-ink px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                Lưu
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                aria-label="Hủy sửa"
                                className="rounded-lg border border-black/12 p-1.5 text-ink-secondary hover:bg-paper"
                              >
                                <X
                                  className="size-3.5 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                              </button>
                            </div>
                          </div>
                          {editQuantityValidation.error ? (
                            <p
                              role="alert"
                              data-testid="edit-quantity-error"
                              className="text-xs text-danger"
                            >
                              {editQuantityValidation.error}
                            </p>
                          ) : null}
                        </form>
                      </li>
                    );
                  }

                  return (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={item.checked}
                          aria-label={`Đánh dấu ${item.title}`}
                          disabled={!canToggle || updateMutation.isPending}
                          title={
                            canToggle
                              ? item.checked
                                ? 'Bỏ đánh dấu hoàn thành'
                                : 'Đánh dấu đã chuẩn bị'
                              : 'Chỉ người được giao hoặc biên tập viên mới tick được'
                          }
                          onClick={() =>
                            updateMutation.mutate({
                              itemId: item.id,
                              input: {
                                checked: !item.checked,
                                expectedVersion: item.version,
                              },
                            })
                          }
                          className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            item.checked
                              ? 'border-success bg-success text-white'
                              : canToggle
                                ? 'border-black/25 bg-surface hover:border-accent'
                                : 'cursor-not-allowed border-black/12 bg-paper opacity-55'
                          }`}
                        >
                          {item.checked ? (
                            <Check
                              className="size-3.5 shrink-0"
                              strokeWidth={2.25}
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-medium break-words ${
                                item.checked
                                  ? 'text-ink-muted line-through'
                                  : 'text-ink'
                              }`}
                            >
                              {item.title}
                            </span>
                            {item.quantity > 1 ? (
                              <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-ink-secondary tabular-nums">
                                ×{item.quantity}
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-ink-muted">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${
                                assignedToMe
                                  ? 'bg-accent-soft font-medium text-accent-hover'
                                  : 'bg-paper text-ink-secondary'
                              }`}
                            >
                              <User
                                className="size-3 shrink-0"
                                strokeWidth={1.6}
                                aria-hidden="true"
                              />
                              <span>
                                {item.assigneeName
                                  ? assignedToMe
                                    ? `${item.assigneeName} (Bạn)`
                                    : item.assigneeName
                                  : 'Chưa giao ai'}
                              </span>
                            </span>
                            {item.checked && item.checkedByName ? (
                              <span>Đã tick bởi {item.checkedByName}</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {canManage ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditing(item)}
                            aria-label={`Sửa ${item.title}`}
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
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(item.id)}
                            aria-label={`Xóa ${item.title}`}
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
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
