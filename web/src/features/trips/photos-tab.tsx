import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import {
  MEDIA_READY_EVENT,
  type MediaReadyEventDetail,
} from '../../lib/realtime-client';
import { formatDateVi } from '../../lib/trip-utils';
import { useDialogFocus } from '../../lib/use-dialog-focus';
import type { MemorySortOption, TripDetail, TripMemory } from '../../types/api';
import {
  MAX_PHOTO_BYTES,
  SUPPORTED_PHOTO_TYPES,
  addTripPhotoMemoryApi,
  completeMediaUploadApi,
  createMediaUploadApi,
  deleteMemoryApi,
  fetchMediaStatusApi,
  fetchMemoryPhotoUrlsApi,
  fetchTripMemoriesApi,
  reactToMemoryApi,
  updateMemoryApi,
  uploadFileToPresignedUrl,
} from './photos-api';

type UploadStage = 'queued' | 'uploading' | 'processing' | 'ready' | 'failed';

type UploadQueueItem = {
  localId: string;
  fileName: string;
  previewUrl: string;
  progress: number;
  stage: UploadStage;
  error: string | null;
};

type AlbumGroup = {
  key: string;
  collectionId: string | null;
  title: string;
  memories: TripMemory[];
  cover: TripMemory;
  authors: string[];
  latestAt: number;
  earliestAt: number;
  totalReactions: number;
  primaryStop: string | null;
};

const UPLOAD_CONCURRENCY = 3;
const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 40;
const REACTION_CHOICES = ['❤️', '😂', '😍'] as const;

const SORT_OPTIONS: Array<{ value: MemorySortOption; label: string }> = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'author_asc', label: 'Tác giả (A–Z)' },
  { value: 'author_desc', label: 'Tác giả (Z–A)' },
  { value: 'most_reacted', label: 'Nhiều cảm xúc nhất' },
  { value: 'by_stop', label: 'Theo địa điểm' },
];

const createMemoryId = (): string => {
  const suffix =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
  return `mem_${suffix}`;
};

const createCollectionId = (): string => {
  const suffix =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
  return `col_${suffix}`;
};

const reactionTotal = (memory: TripMemory): number =>
  memory.reactions.reduce((sum, item) => sum + item.count, 0);

const sortMemoriesList = (
  items: TripMemory[],
  sort: MemorySortOption,
): TripMemory[] => {
  const timeOf = (entry: TripMemory) => new Date(entry.createdAt).getTime();
  return [...items].sort((left, right) => {
    switch (sort) {
      case 'oldest':
        return timeOf(left) - timeOf(right);
      case 'author_asc': {
        const cmp = left.authorName.localeCompare(right.authorName, 'vi');
        return cmp !== 0 ? cmp : timeOf(right) - timeOf(left);
      }
      case 'author_desc': {
        const cmp = right.authorName.localeCompare(left.authorName, 'vi');
        return cmp !== 0 ? cmp : timeOf(right) - timeOf(left);
      }
      case 'most_reacted': {
        const diff = reactionTotal(right) - reactionTotal(left);
        return diff !== 0 ? diff : timeOf(right) - timeOf(left);
      }
      case 'by_stop': {
        const leftStop = left.stopName ?? '\uffff';
        const rightStop = right.stopName ?? '\uffff';
        const cmp = leftStop.localeCompare(rightStop, 'vi');
        return cmp !== 0 ? cmp : timeOf(right) - timeOf(left);
      }
      case 'newest':
      default:
        return timeOf(right) - timeOf(left);
    }
  });
};

const buildAlbumGroups = (
  sortedMemories: TripMemory[],
  sort: MemorySortOption,
): AlbumGroup[] => {
  const grouped = new Map<string, TripMemory[]>();

  // Count how many photos share the same non-empty caption (for grouping legacy or matching-caption photos)
  const captionCounts = new Map<string, number>();
  for (const memory of sortedMemories) {
    if (!memory.collectionId && memory.text?.trim()) {
      const normalized = memory.text.trim().toLowerCase();
      captionCounts.set(normalized, (captionCounts.get(normalized) ?? 0) + 1);
    }
  }

  for (const memory of sortedMemories) {
    let key: string;
    if (memory.collectionId) {
      key = `col:${memory.collectionId}`;
    } else if (
      memory.text?.trim() &&
      (captionCounts.get(memory.text.trim().toLowerCase()) ?? 0) >= 2
    ) {
      key = `txt:${memory.text.trim().toLowerCase()}`;
    } else {
      key = `single:${memory.id}`;
    }

    const bucket = grouped.get(key) ?? [];
    bucket.push(memory);
    grouped.set(key, bucket);
  }

  const groups: AlbumGroup[] = [];
  for (const [key, items] of grouped.entries()) {
    const ordered = sortMemoriesList(items, sort);
    const cover = ordered[0];
    const times = ordered.map((item) => new Date(item.createdAt).getTime());
    const authors = Array.from(new Set(ordered.map((item) => item.authorName)));
    const totalReactions = ordered.reduce(
      (sum, item) => sum + reactionTotal(item),
      0,
    );
    const title =
      ordered.find((item) => item.collectionTitle)?.collectionTitle ??
      ordered.find((item) => item.text)?.text ??
      cover.stopName ??
      'Bộ ảnh chuyến đi';

    groups.push({
      key,
      collectionId: cover.collectionId ?? null,
      title,
      memories: ordered,
      cover,
      authors,
      latestAt: Math.max(...times),
      earliestAt: Math.min(...times),
      totalReactions,
      primaryStop: ordered.find((item) => item.stopName)?.stopName ?? null,
    });
  }

  return groups.sort((left, right) => {
    switch (sort) {
      case 'oldest':
        return left.earliestAt - right.earliestAt;
      case 'author_asc': {
        const cmp = (left.authors[0] ?? '').localeCompare(
          right.authors[0] ?? '',
          'vi',
        );
        return cmp !== 0 ? cmp : right.latestAt - left.latestAt;
      }
      case 'author_desc': {
        const cmp = (right.authors[0] ?? '').localeCompare(
          left.authors[0] ?? '',
          'vi',
        );
        return cmp !== 0 ? cmp : right.latestAt - left.latestAt;
      }
      case 'most_reacted': {
        const diff = right.totalReactions - left.totalReactions;
        return diff !== 0 ? diff : right.latestAt - left.latestAt;
      }
      case 'by_stop': {
        const leftStop = left.primaryStop ?? '\uffff';
        const rightStop = right.primaryStop ?? '\uffff';
        const cmp = leftStop.localeCompare(rightStop, 'vi');
        return cmp !== 0 ? cmp : right.latestAt - left.latestAt;
      }
      case 'newest':
      default:
        return right.latestAt - left.latestAt;
    }
  });
};

const waitForPollOrMediaReady = (
  mediaId: string,
  ms: number,
): Promise<MediaReadyEventDetail | null> =>
  new Promise((resolve) => {
    const onReady = (event: Event) => {
      const detail = (event as CustomEvent<MediaReadyEventDetail>).detail;
      if (detail?.mediaId === mediaId) {
        window.clearTimeout(timer);
        window.removeEventListener(MEDIA_READY_EVENT, onReady);
        resolve(detail);
      }
    };

    const timer = window.setTimeout(() => {
      window.removeEventListener(MEDIA_READY_EVENT, onReady);
      resolve(null);
    }, ms);

    window.addEventListener(MEDIA_READY_EVENT, onReady);
  });

const PhotoGridCard = ({
  tripId,
  memory,
  onOpen,
}: {
  tripId: string;
  memory: TripMemory;
  onOpen: () => void;
}) => {
  const { data: photo, isLoading } = useQuery({
    queryKey: ['trips', 'memory-photo', tripId, memory.id],
    queryFn: () => fetchMemoryPhotoUrlsApi(tripId, memory.id),
    staleTime: 4 * 60_000,
    retry: 1,
  });

  const src = photo?.thumbnailUrl ?? photo?.feedUrl ?? photo?.url ?? null;

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="photo-grid-card"
      className="tb-card tb-card-interactive group min-w-0 overflow-hidden rounded-xl text-start hover:border-accent/40 focus:outline-none focus:ring-2 focus:ring-accent/25"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-subtle">
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-ink-muted">
            <Loader2
              className="size-5 shrink-0 animate-spin"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </div>
        ) : src ? (
          <img
            src={src}
            alt={memory.text ?? memory.stopName ?? 'Ảnh chuyến đi'}
            loading="lazy"
            className="tb-content-image h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-ink-muted">
            <ImageIcon
              className="size-5 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
        )}
      </div>

      <div className="space-y-1 p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-medium text-ink">
            {memory.authorName}
          </span>
          <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
            {formatDateVi(memory.createdAt.slice(0, 10))}
          </span>
        </div>
        {memory.stopName ? (
          <p className="flex items-center gap-1 truncate text-[11px] text-ink-muted">
            <MapPin
              className="size-3 shrink-0"
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <span className="truncate">{memory.stopName}</span>
          </p>
        ) : null}
        {memory.text ? (
          <p className="line-clamp-1 text-xs text-ink-secondary">
            {memory.text}
          </p>
        ) : null}
      </div>
    </button>
  );
};

const AlbumCollectionCard = ({
  tripId,
  group,
  onOpen,
}: {
  tripId: string;
  group: AlbumGroup;
  onOpen: () => void;
}) => {
  const { data: photo, isLoading } = useQuery({
    queryKey: ['trips', 'memory-photo', tripId, group.cover.id],
    queryFn: () => fetchMemoryPhotoUrlsApi(tripId, group.cover.id),
    staleTime: 4 * 60_000,
    retry: 1,
  });

  const src = photo?.thumbnailUrl ?? photo?.feedUrl ?? photo?.url ?? null;

  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="album-collection-card"
      className="tb-card tb-card-interactive group min-w-0 overflow-hidden rounded-xl text-start hover:border-accent/45 focus:outline-none focus:ring-2 focus:ring-accent/25"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-subtle">
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-ink-muted">
            <Loader2
              className="size-5 shrink-0 animate-spin"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </div>
        ) : src ? (
          <img
            src={src}
            alt={group.title}
            loading="lazy"
            className="tb-content-image h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-ink-muted">
            <ImageIcon
              className="size-5 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
        )}
        <span className="absolute end-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap text-white tabular-nums backdrop-blur-xs">
          <Layers
            className="size-3 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{group.memories.length} ảnh</span>
        </span>
      </div>

      <div className="space-y-1 p-3">
        <p className="line-clamp-1 text-sm font-semibold text-ink">
          {group.title}
        </p>
        <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary">
          <span className="truncate">{group.authors.join(', ')}</span>
          <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
            {formatDateVi(group.cover.createdAt.slice(0, 10))}
          </span>
        </div>
        {group.primaryStop ? (
          <p className="flex items-center gap-1 truncate text-[11px] text-ink-muted">
            <MapPin
              className="size-3 shrink-0"
              strokeWidth={1.6}
              aria-hidden="true"
            />
            <span className="truncate">{group.primaryStop}</span>
          </p>
        ) : null}
      </div>
    </button>
  );
};

const PhotoLightbox = ({
  tripId,
  memories,
  activeIndex,
  onClose,
  onChangeIndex,
  onReact,
  onUpdateDescription,
  onDelete,
  updating,
  deleting,
}: {
  tripId: string;
  memories: TripMemory[];
  activeIndex: number;
  onClose: () => void;
  onChangeIndex: (next: number) => void;
  onReact: (memoryId: string, emoji: string | null) => void;
  onUpdateDescription: (
    memoryId: string,
    patch: { text: string | null; collectionTitle?: string | null },
  ) => Promise<void>;
  onDelete: (memoryId: string) => void;
  updating: boolean;
  deleting: boolean;
}) => {
  const memory = memories[activeIndex];
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftCollectionTitle, setDraftCollectionTitle] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocus({
    open: Boolean(memory),
    containerRef: dialogRef,
    onClose,
    closeOnEscape: !editing,
  });

  const { data: photo } = useQuery({
    queryKey: ['trips', 'memory-photo', tripId, memory?.id],
    queryFn: () => fetchMemoryPhotoUrlsApi(tripId, memory.id),
    enabled: Boolean(memory),
    staleTime: 4 * 60_000,
  });

  useEffect(() => {
    setEditing(false);
    setEditError(null);
  }, [memory?.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (editing) {
        return;
      }
      if (event.key === 'ArrowLeft' && activeIndex > 0) {
        onChangeIndex(activeIndex - 1);
      } else if (
        event.key === 'ArrowRight' &&
        activeIndex < memories.length - 1
      ) {
        onChangeIndex(activeIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, editing, memories.length, onChangeIndex]);

  if (!memory) {
    return null;
  }

  const canEdit = memory.canEdit ?? memory.canDelete;
  const displaySrc =
    photo?.feedUrl ?? photo?.url ?? photo?.thumbnailUrl ?? null;

  const startEdit = () => {
    setDraftText(memory.text ?? '');
    setDraftCollectionTitle(memory.collectionTitle ?? '');
    setEditError(null);
    setEditing(true);
  };

  const handleSaveDescription = async (event: FormEvent) => {
    event.preventDefault();
    setEditError(null);
    try {
      await onUpdateDescription(memory.id, {
        text: draftText.trim() || null,
        ...(memory.collectionId
          ? { collectionTitle: draftCollectionTitle.trim() || null }
          : {}),
      });
      setEditing(false);
    } catch (error) {
      setEditError(
        error instanceof ApiClientError
          ? error.message
          : 'Không thể cập nhật mô tả lúc này.',
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh chuyến đi"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="tb-popover relative flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden overscroll-contain rounded-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/8 px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink">
              {memory.authorName}
              {memory.stopName ? ` · ${memory.stopName}` : ''}
            </p>
            <p className="font-mono text-xs text-ink-muted tabular-nums">
              {formatDateVi(memory.createdAt.slice(0, 10))} · {activeIndex + 1}/
              {memories.length}
              {memory.collectionTitle ? ` · ${memory.collectionTitle}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {canEdit ? (
              <button
                type="button"
                onClick={startEdit}
                aria-label="Sửa mô tả ảnh"
                className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink"
              >
                <Pencil
                  className="size-4 shrink-0"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            {photo?.url ? (
              <a
                href={photo.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Mở ảnh gốc"
                className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink"
              >
                <Download
                  className="size-4 shrink-0"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </a>
            ) : null}
            {memory.canDelete ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => onDelete(memory.id)}
                aria-label="Xoá ảnh này"
                className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
              >
                <Trash2
                  className="size-4 shrink-0"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem ảnh"
              className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink"
            >
              <X
                className="size-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-[300px] flex-1 items-center justify-center bg-ink">
          {displaySrc ? (
            <img
              src={displaySrc}
              alt={memory.text ?? memory.stopName ?? 'Ảnh chuyến đi'}
              className="max-h-[60dvh] max-w-full object-contain outline outline-1 -outline-offset-1 outline-white/10"
            />
          ) : (
            <Loader2
              className="size-6 shrink-0 animate-spin text-white/70"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          )}

          {activeIndex > 0 ? (
            <button
              type="button"
              aria-label="Ảnh trước"
              onClick={() => onChangeIndex(activeIndex - 1)}
              className="absolute left-3 rounded-full bg-black/55 p-2 text-white transition-colors hover:bg-black/75"
            >
              <ChevronLeft
                className="size-5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          ) : null}

          {activeIndex < memories.length - 1 ? (
            <button
              type="button"
              aria-label="Ảnh tiếp theo"
              onClick={() => onChangeIndex(activeIndex + 1)}
              className="absolute right-3 rounded-full bg-black/55 p-2 text-white transition-colors hover:bg-black/75"
            >
              <ChevronRight
                className="size-5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          ) : null}
        </div>

        <div className="border-t border-black/8 px-5 py-3">
          {editing ? (
            <form onSubmit={handleSaveDescription} className="space-y-2.5">
              {editError ? (
                <p role="alert" className="text-xs text-danger">
                  {editError}
                </p>
              ) : null}
              <textarea
                rows={2}
                maxLength={2000}
                value={draftText}
                onChange={(event) => setDraftText(event.target.value)}
                placeholder="Nhập mô tả cho ảnh này…"
                aria-label="Chỉnh sửa mô tả ảnh"
                className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base leading-normal text-ink focus:border-accent focus:outline-none sm:text-sm"
              />
              {memory.collectionId ? (
                <input
                  type="text"
                  maxLength={200}
                  value={draftCollectionTitle}
                  onChange={(event) =>
                    setDraftCollectionTitle(event.target.value)
                  }
                  placeholder="Tên album nhóm (tuỳ chọn)"
                  aria-label="Tên album nhóm"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                />
              ) : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded-lg border border-black/12 bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                >
                  {updating ? 'Đang lưu' : 'Lưu mô tả'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <p className="text-sm leading-normal text-pretty break-words text-ink-secondary">
                  {memory.text ?? 'Không có chú thích'}
                </p>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={startEdit}
                    className="shrink-0 text-xs font-medium text-accent transition-colors hover:text-accent-hover"
                  >
                    Sửa mô tả
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5">
                {REACTION_CHOICES.map((emoji) => {
                  const current = memory.reactions.find(
                    (item) => item.emoji === emoji,
                  );
                  const active = Boolean(current?.isYou);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onReact(memory.id, active ? null : emoji)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                        active
                          ? 'border-accent bg-accent-soft text-accent-hover'
                          : 'border-black/10 bg-surface text-ink-secondary hover:bg-paper'
                      }`}
                    >
                      <span>{emoji}</span>
                      <span className="font-mono tabular-nums">
                        {current?.count ?? 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const PhotosTab = ({
  trip,
  pollIntervalMs = POLL_INTERVAL_MS,
}: {
  trip: TripDetail;
  pollIntervalMs?: number;
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);

  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string>('');
  const [uploadCollectionMode, setUploadCollectionMode] =
    useState<string>('auto');
  const [caption, setCaption] = useState('');
  const [draggingOver, setDraggingOver] = useState(false);

  const [sortBy, setSortBy] = useState<MemorySortOption>('newest');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'collections' | 'grid'>(
    'collections',
  );
  const [openGroupKey, setOpenGroupKey] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    items: TripMemory[];
    index: number;
  } | null>(null);

  const memoriesKey = useMemo(
    () => ['trips', 'memories', trip.id, sortBy],
    [sortBy, trip.id],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const {
    data: memories = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: memoriesKey,
    queryFn: () =>
      sortBy === 'newest'
        ? fetchTripMemoriesApi(trip.id)
        : fetchTripMemoriesApi(trip.id, { sort: sortBy }),
  });

  const photoMemories = useMemo(
    () =>
      sortMemoriesList(
        memories.filter((item) => item.kind === 'photo' && item.hasPhoto),
        sortBy,
      ),
    [memories, sortBy],
  );

  const authorOptions = useMemo(
    () =>
      Array.from(new Set(photoMemories.map((item) => item.authorName))).sort(
        (a, b) => a.localeCompare(b, 'vi'),
      ),
    [photoMemories],
  );

  const filteredPhotos = useMemo(
    () =>
      authorFilter === 'all'
        ? photoMemories
        : photoMemories.filter((item) => item.authorName === authorFilter),
    [authorFilter, photoMemories],
  );

  const albumGroups = useMemo(
    () => buildAlbumGroups(filteredPhotos, sortBy),
    [filteredPhotos, sortBy],
  );

  const existingCollections = useMemo(() => {
    const map = new Map<string, { id: string; title: string; count: number }>();
    for (const memory of photoMemories) {
      if (!memory.collectionId) {
        continue;
      }
      const existing = map.get(memory.collectionId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(memory.collectionId, {
          id: memory.collectionId,
          title: memory.collectionTitle ?? memory.text ?? 'Bộ ảnh chung',
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [photoMemories]);

  const activeGroup = useMemo(
    () => albumGroups.find((group) => group.key === openGroupKey) ?? null,
    [albumGroups, openGroupKey],
  );

  const allStops = useMemo(
    () =>
      trip.days.flatMap((day) =>
        day.places.map((place) => ({
          id: place.id,
          label: `Ngày ${day.dayNumber}: ${place.name ?? 'Địa điểm'}`,
        })),
      ),
    [trip.days],
  );

  const reactMutation = useMutation({
    mutationFn: (params: { memoryId: string; emoji: string | null }) =>
      reactToMemoryApi(trip.id, params.memoryId, params.emoji),
    onSuccess: (reactions, variables) => {
      queryClient.setQueryData<TripMemory[]>(memoriesKey, (current) =>
        current?.map((item) =>
          item.id === variables.memoryId ? { ...item, reactions } : item,
        ),
      );
      setLightboxState((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === variables.memoryId ? { ...item, reactions } : item,
              ),
            }
          : null,
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: (params: {
      memoryId: string;
      patch: { text?: string | null; collectionTitle?: string | null };
    }) => updateMemoryApi(trip.id, params.memoryId, params.patch),
    onSuccess: (updated) => {
      queryClient.setQueryData<TripMemory[]>(memoriesKey, (current) =>
        current?.map((item) => (item.id === updated.id ? updated : item)),
      );
      setLightboxState((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : null,
      );
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'memories', trip.id],
      });
      toast.success('Đã cập nhật mô tả bài đăng.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (memoryId: string) => deleteMemoryApi(trip.id, memoryId),
    onSuccess: () => {
      setLightboxState(null);
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'memories', trip.id],
      });
    },
  });

  const patchQueueItem = useCallback(
    (localId: string, patch: Partial<UploadQueueItem>) => {
      if (!mountedRef.current) {
        return;
      }
      setQueue((current) =>
        current.map((item) =>
          item.localId === localId ? { ...item, ...patch } : item,
        ),
      );
    },
    [],
  );

  const processSingleFile = useCallback(
    async (
      file: File,
      localId: string,
      stopId: string,
      noteText: string,
      collectionId: string | null,
      collectionTitle: string | null,
    ): Promise<void> => {
      if (
        !SUPPORTED_PHOTO_TYPES.includes(
          file.type as (typeof SUPPORTED_PHOTO_TYPES)[number],
        )
      ) {
        patchQueueItem(localId, {
          stage: 'failed',
          error: 'Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.',
        });
        return;
      }

      if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) {
        patchQueueItem(localId, {
          stage: 'failed',
          error: 'Dung lượng ảnh phải nhỏ hơn 10 MB.',
        });
        return;
      }

      try {
        patchQueueItem(localId, { stage: 'uploading', progress: 5 });
        const session = await createMediaUploadApi(file.type, file.size);

        await uploadFileToPresignedUrl(
          session.putUrl,
          file,
          session.requiredHeaders,
          (percent) => {
            patchQueueItem(localId, { progress: percent });
          },
        );

        patchQueueItem(localId, { stage: 'processing', progress: 100 });
        await completeMediaUploadApi(session.mediaId, session.uploadId);

        let finalStatus = 'pending';
        for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
          const pushed = await waitForPollOrMediaReady(
            session.mediaId,
            pollIntervalMs,
          );
          if (pushed) {
            finalStatus = pushed.status;
            if (finalStatus === 'ready') {
              break;
            }
            if (finalStatus === 'failed') {
              throw new Error(
                pushed.errorCode
                  ? `Xử lý ảnh thất bại (${pushed.errorCode}).`
                  : 'Worker xử lý ảnh thất bại.',
              );
            }
          }
          const statusRes = await fetchMediaStatusApi(session.mediaId);
          finalStatus = statusRes.status;
          if (finalStatus === 'ready') {
            break;
          }
          if (finalStatus === 'failed' || finalStatus === 'expired') {
            throw new Error(
              statusRes.errorCode
                ? `Xử lý ảnh thất bại (${statusRes.errorCode}).`
                : 'Worker xử lý ảnh thất bại.',
            );
          }
        }

        if (finalStatus !== 'ready') {
          throw new Error(
            'Ảnh đang được xử lý nền chậm hơn dự kiến. Tải lại sau ít phút.',
          );
        }

        await addTripPhotoMemoryApi(trip.id, {
          id: createMemoryId(),
          photoId: session.mediaId,
          stopId: stopId || null,
          text: noteText || null,
          ...(collectionId ? { collectionId } : {}),
          ...(collectionTitle ? { collectionTitle } : {}),
        });

        patchQueueItem(localId, { stage: 'ready', error: null });
        void queryClient.invalidateQueries({
          queryKey: ['trips', 'memories', trip.id],
        });
      } catch (error) {
        const message =
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'Tải ảnh thất bại.';
        patchQueueItem(localId, { stage: 'failed', error: message });
      }
    },
    [patchQueueItem, pollIntervalMs, queryClient, trip.id],
  );

  const enqueueFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) {
        return;
      }

      const stopSnapshot = selectedStopId;
      const captionSnapshot = caption.trim();

      let batchCollectionId: string | null = null;
      let batchCollectionTitle: string | null = null;

      if (uploadCollectionMode === 'none') {
        batchCollectionId = null;
        batchCollectionTitle = null;
      } else if (uploadCollectionMode !== 'auto') {
        const chosen = existingCollections.find(
          (entry) => entry.id === uploadCollectionMode,
        );
        if (chosen) {
          batchCollectionId = chosen.id;
          batchCollectionTitle = chosen.title;
        }
      } else {
        // Auto-group into a shared album when uploading 2+ photos or matching an existing collection title
        const matchingCollection = captionSnapshot
          ? existingCollections.find(
              (entry) =>
                entry.title.trim().toLowerCase() ===
                captionSnapshot.toLowerCase(),
            )
          : undefined;

        if (matchingCollection) {
          batchCollectionId = matchingCollection.id;
          batchCollectionTitle = matchingCollection.title;
        } else if (files.length >= 2) {
          batchCollectionId = createCollectionId();
          batchCollectionTitle =
            captionSnapshot ||
            `Bộ ảnh ${formatDateVi(new Date().toISOString().slice(0, 10))}`;
        }
      }

      const tasks = files.map((file) => {
        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const previewUrl =
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : '';
        return {
          file,
          item: {
            localId,
            fileName: file.name,
            previewUrl,
            progress: 0,
            stage: 'queued' as UploadStage,
            error: null,
          },
        };
      });

      setQueue((current) => [...tasks.map((t) => t.item), ...current]);
      setCaption('');

      let cursor = 0;
      const runWorker = async () => {
        while (cursor < tasks.length) {
          const currentIndex = cursor;
          cursor += 1;
          const task = tasks[currentIndex];
          await processSingleFile(
            task.file,
            task.item.localId,
            stopSnapshot,
            captionSnapshot,
            batchCollectionId,
            batchCollectionTitle,
          );
        }
      };

      const workerCount = Math.min(UPLOAD_CONCURRENCY, tasks.length);
      for (let index = 0; index < workerCount; index += 1) {
        void runWorker();
      }
    },
    [
      caption,
      existingCollections,
      processSingleFile,
      selectedStopId,
      uploadCollectionMode,
    ],
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    enqueueFiles(selected);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingOver(false);
    const dropped = Array.from(event.dataTransfer.files ?? []);
    enqueueFiles(dropped);
  };

  const completedCount = queue.filter((item) => item.stage === 'ready').length;
  const activeCount = queue.filter(
    (item) =>
      item.stage === 'queued' ||
      item.stage === 'uploading' ||
      item.stage === 'processing',
  ).length;

  return (
    <div className="space-y-6">
      <section className="tb-card rounded-2xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/6 pb-3.5">
          <div className="min-w-0">
            <h2 className="text-base leading-[1.3] font-semibold text-balance text-ink">
              Tải nhiều ảnh lên album chuyến đi
            </h2>
            <p className="mt-1 max-w-[66ch] text-xs leading-normal text-pretty text-ink-muted">
              Khi tải nhiều ảnh cùng một mô tả, các ảnh sẽ tự động được gom vào
              một bộ ảnh (collection) chung; bạn vẫn có thể chỉnh sửa mô tả
              riêng từng ảnh sau khi đăng.
            </p>
          </div>
          <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
            JPEG / PNG / WebP · tối đa 10 MB
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            aria-label="Gắn ảnh với địa điểm"
            value={selectedStopId}
            onChange={(event) => setSelectedStopId(event.target.value)}
            className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
          >
            <option value="">Ảnh chung của chuyến đi (không gắn điểm)</option>
            {allStops.map((stop) => (
              <option key={stop.id} value={stop.id}>
                {stop.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Chọn album gom nhóm"
            value={uploadCollectionMode}
            onChange={(event) => setUploadCollectionMode(event.target.value)}
            className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
          >
            <option value="auto">Tự động gom lô ảnh / cùng mô tả</option>
            <option value="none">Đăng từng ảnh lẻ (không gom)</option>
            {existingCollections.map((collection) => (
              <option key={collection.id} value={collection.id}>
                Thêm vào: {collection.title} ({collection.count})
              </option>
            ))}
          </select>

          <input
            type="text"
            maxLength={500}
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Mô tả chung cho bộ ảnh (tuỳ chọn)"
            aria-label="Chú thích ảnh"
            className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
          />
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDraggingOver(true);
          }}
          onDragLeave={() => setDraggingOver(false)}
          onDrop={handleDrop}
          className={`mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
            draggingOver
              ? 'border-accent bg-accent-soft'
              : 'border-black/15 bg-paper/60'
          }`}
        >
          <Upload
            className="size-6 shrink-0 text-accent"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          <p className="mt-2 text-sm font-medium text-ink">
            Kéo thả nhiều ảnh vào đây hoặc chọn từ máy
          </p>
          <p className="mt-0.5 max-w-[52ch] text-xs leading-normal text-pretty text-ink-muted">
            Tải song song tối đa 3 ảnh cùng lúc, tự động gom lô ảnh thành một bộ
            album chung
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Chọn nhiều ảnh"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
          >
            Chọn nhiều ảnh
          </button>
        </div>

        {queue.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-ink-secondary">
              <span className="font-mono tabular-nums">
                Hàng đợi: {activeCount} đang chạy · {completedCount}/
                {queue.length} hoàn tất
              </span>
              {activeCount === 0 ? (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-xs font-medium text-ink-muted hover:text-ink"
                >
                  Ẩn danh sách
                </button>
              ) : null}
            </div>

            <ul className="space-y-2">
              {queue.map((item) => (
                <li
                  key={item.localId}
                  className="flex items-center gap-3 rounded-xl border border-black/8 bg-paper/60 p-2.5"
                >
                  {item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.fileName}
                      className="tb-content-image size-10 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-subtle">
                      <ImageIcon
                        className="size-4 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-ink">
                        {item.fileName}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums">
                        {item.stage === 'queued' && (
                          <span className="text-ink-muted">Đang chờ</span>
                        )}
                        {item.stage === 'uploading' && (
                          <span className="text-accent">
                            Tải lên {item.progress}%
                          </span>
                        )}
                        {item.stage === 'processing' && (
                          <span className="inline-flex items-center gap-1 text-accent">
                            <Loader2
                              className="size-3 shrink-0 animate-spin"
                              aria-hidden="true"
                            />
                            Đang nén nền
                          </span>
                        )}
                        {item.stage === 'ready' && (
                          <span className="inline-flex items-center gap-1 text-success">
                            <CheckCircle2
                              className="size-3 shrink-0"
                              aria-hidden="true"
                            />
                            Sẵn sàng
                          </span>
                        )}
                        {item.stage === 'failed' && (
                          <span className="text-danger">Lỗi</span>
                        )}
                      </span>
                    </div>

                    {item.stage === 'uploading' ||
                    item.stage === 'processing' ? (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/8">
                        <div
                          className="h-full w-full origin-left rounded-full bg-accent transition-transform duration-150 ease-out"
                          style={{
                            transform: `scaleX(${Math.min(
                              1,
                              Math.max(
                                0,
                                (item.stage === 'processing'
                                  ? 100
                                  : item.progress) / 100,
                              ),
                            )})`,
                          }}
                        />
                      </div>
                    ) : null}

                    {item.error ? (
                      <p className="text-[11px] text-danger">{item.error}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base leading-[1.3] font-semibold text-ink">
              Album chuyến đi
            </h2>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {filteredPhotos.length} ảnh
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-black/5 p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={viewMode === 'collections'}
                onClick={() => {
                  setViewMode('collections');
                  setOpenGroupKey(null);
                }}
                className={`rounded-[6px] px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'collections'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Theo bộ ảnh
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => {
                  setViewMode('grid');
                  setOpenGroupKey(null);
                }}
                className={`rounded-[6px] px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Tất cả ảnh
              </button>
            </div>

            {authorOptions.length > 1 ? (
              <select
                aria-label="Lọc theo tác giả"
                value={authorFilter}
                onChange={(event) => {
                  setAuthorFilter(event.target.value);
                  setOpenGroupKey(null);
                }}
                className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
              >
                <option value="all">Tất cả tác giả</option>
                {authorOptions.map((author) => (
                  <option key={author} value={author}>
                    {author}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              aria-label="Sắp xếp album"
              value={sortBy}
              onChange={(event) =>
                setSortBy(event.target.value as MemorySortOption)
              }
              className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  Sắp xếp: {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((slot) => (
              <div key={slot} className="tb-card aspect-[4/3] rounded-xl" />
            ))}
          </div>
        ) : isError ? (
          <div className="flex items-center gap-3 rounded-xl border border-danger/20 bg-danger-soft p-4 text-sm text-danger">
            <AlertCircle
              className="size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Không tải được album ảnh.</span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="underline [text-underline-position:from-font] decoration-from-font"
            >
              Thử lại
            </button>
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/15 bg-surface p-10 text-center">
            <p className="text-sm font-medium text-ink">
              {photoMemories.length === 0
                ? 'Chưa có ảnh nào trong chuyến đi'
                : 'Không có ảnh nào khớp bộ lọc tác giả'}
            </p>
            <p className="mx-auto mt-1 max-w-[46ch] text-xs leading-normal text-pretty text-ink-muted">
              {photoMemories.length === 0
                ? 'Tải lô ảnh đầu tiên lên phía trên để chia sẻ cùng cả nhóm.'
                : 'Chọn “Tất cả tác giả” để xem lại toàn bộ album.'}
            </p>
          </div>
        ) : viewMode === 'collections' && activeGroup ? (
          <div className="space-y-4">
            <div className="tb-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setOpenGroupKey(null)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-black/12 bg-paper py-1 ps-2 pe-2.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                >
                  <ArrowLeft
                    className="size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Tất cả bộ ảnh</span>
                </button>
                <div className="flex min-w-0 items-center gap-1.5">
                  <FolderOpen
                    className="size-4 shrink-0 text-accent"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h3 className="truncate text-sm font-semibold text-ink">
                    {activeGroup.title}
                  </h3>
                </div>
              </div>
              <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                {activeGroup.memories.length} ảnh
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {activeGroup.memories.map((memory, index) => (
                <PhotoGridCard
                  key={memory.id}
                  tripId={trip.id}
                  memory={memory}
                  onOpen={() =>
                    setLightboxState({ items: activeGroup.memories, index })
                  }
                />
              ))}
            </div>
          </div>
        ) : viewMode === 'collections' ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {albumGroups.map((group) =>
              group.memories.length > 1 ? (
                <AlbumCollectionCard
                  key={group.key}
                  tripId={trip.id}
                  group={group}
                  onOpen={() => setOpenGroupKey(group.key)}
                />
              ) : (
                <PhotoGridCard
                  key={group.cover.id}
                  tripId={trip.id}
                  memory={group.cover}
                  onOpen={() => {
                    const idx = filteredPhotos.findIndex(
                      (item) => item.id === group.cover.id,
                    );
                    setLightboxState({
                      items: filteredPhotos,
                      index: idx >= 0 ? idx : 0,
                    });
                  }}
                />
              ),
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {filteredPhotos.map((memory, index) => (
              <PhotoGridCard
                key={memory.id}
                tripId={trip.id}
                memory={memory}
                onOpen={() =>
                  setLightboxState({ items: filteredPhotos, index })
                }
              />
            ))}
          </div>
        )}
      </section>

      {lightboxState !== null ? (
        <PhotoLightbox
          tripId={trip.id}
          memories={lightboxState.items}
          activeIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
          onChangeIndex={(next) =>
            setLightboxState((current) =>
              current ? { ...current, index: next } : null,
            )
          }
          onReact={(memoryId, emoji) =>
            reactMutation.mutate({ memoryId, emoji })
          }
          onUpdateDescription={async (memoryId, patch) => {
            await updateMutation.mutateAsync({ memoryId, patch });
          }}
          onDelete={(memoryId) => deleteMutation.mutate(memoryId)}
          updating={updateMutation.isPending}
          deleting={deleteMutation.isPending}
        />
      ) : null}
    </div>
  );
};
