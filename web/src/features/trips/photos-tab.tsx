import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Image as ImageIcon,
  Loader2,
  MapPin,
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
} from 'react';
import { ApiClientError } from '../../lib/api-client';
import {
  MEDIA_READY_EVENT,
  type MediaReadyEventDetail,
} from '../../lib/realtime-client';
import { formatDateVi } from '../../lib/trip-utils';
import type { TripDetail, TripMemory } from '../../types/api';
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
  uploadFileToPresignedUrl,
} from './photos-api';

type UploadStage =
  | 'queued'
  | 'uploading'
  | 'processing'
  | 'ready'
  | 'failed';

type UploadQueueItem = {
  localId: string;
  fileName: string;
  previewUrl: string;
  progress: number;
  stage: UploadStage;
  error: string | null;
};

const UPLOAD_CONCURRENCY = 3;
const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 40;
const REACTION_CHOICES = ['❤️', '😂', '😍'] as const;

const createMemoryId = (): string => {
  const suffix =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}${Math.floor(Math.random() * 10_000)}`;
  return `mem_${suffix}`;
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
      className="group overflow-hidden rounded-xl border border-black/8 bg-white text-left transition-colors hover:border-[#C2410C]/40 focus:outline-none focus:ring-2 focus:ring-[#C2410C]/25"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EFEDE6]">
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-[#78716C]">
            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.6} />
          </div>
        ) : src ? (
          <img
            src={src}
            alt={memory.text ?? memory.stopName ?? 'Ảnh chuyến đi'}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-[#78716C]">
            <ImageIcon className="h-5 w-5" strokeWidth={1.5} />
          </div>
        )}
      </div>

      <div className="space-y-1 p-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-medium text-[#1A1917]">
            {memory.authorName}
          </span>
          <span className="shrink-0 font-mono text-[11px] text-[#78716C] tabular-nums">
            {formatDateVi(memory.createdAt.slice(0, 10))}
          </span>
        </div>
        {memory.stopName ? (
          <p className="flex items-center gap-1 truncate text-[11px] text-[#78716C]">
            <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.6} />
            <span className="truncate">{memory.stopName}</span>
          </p>
        ) : null}
        {memory.text ? (
          <p className="line-clamp-1 text-xs text-[#57534E]">{memory.text}</p>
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
  onDelete,
  deleting,
}: {
  tripId: string;
  memories: TripMemory[];
  activeIndex: number;
  onClose: () => void;
  onChangeIndex: (next: number) => void;
  onReact: (memoryId: string, emoji: string | null) => void;
  onDelete: (memoryId: string) => void;
  deleting: boolean;
}) => {
  const memory = memories[activeIndex];

  const { data: photo } = useQuery({
    queryKey: ['trips', 'memory-photo', tripId, memory?.id],
    queryFn: () => fetchMemoryPhotoUrlsApi(tripId, memory.id),
    enabled: Boolean(memory),
    staleTime: 4 * 60_000,
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowLeft' && activeIndex > 0) {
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
  }, [activeIndex, memories.length, onChangeIndex, onClose]);

  if (!memory) {
    return null;
  }

  const displaySrc = photo?.feedUrl ?? photo?.url ?? photo?.thumbnailUrl ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh chuyến đi"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-black/8 px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[#1A1917]">
              {memory.authorName}
              {memory.stopName ? ` · ${memory.stopName}` : ''}
            </p>
            <p className="font-mono text-xs text-[#78716C] tabular-nums">
              {formatDateVi(memory.createdAt.slice(0, 10))} · {activeIndex + 1}/
              {memories.length}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {photo?.url ? (
              <a
                href={photo.url}
                target="_blank"
                rel="noreferrer"
                aria-label="Mở ảnh gốc"
                className="rounded-lg p-1.5 text-[#57534E] hover:bg-black/5 hover:text-[#1A1917]"
              >
                <Download className="h-4 w-4" strokeWidth={1.6} />
              </a>
            ) : null}
            {memory.canDelete ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => onDelete(memory.id)}
                aria-label="Xoá ảnh này"
                className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.6} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem ảnh"
              className="rounded-lg p-1.5 text-[#57534E] hover:bg-black/5 hover:text-[#1A1917]"
            >
              <X className="h-4 w-4" strokeWidth={1.7} />
            </button>
          </div>
        </div>

        <div className="relative flex min-h-[320px] flex-1 items-center justify-center bg-[#1A1917]">
          {displaySrc ? (
            <img
              src={displaySrc}
              alt={memory.text ?? memory.stopName ?? 'Ảnh chuyến đi'}
              className="max-h-[65vh] max-w-full object-contain"
            />
          ) : (
            <Loader2
              className="h-6 w-6 animate-spin text-white/70"
              strokeWidth={1.6}
            />
          )}

          {activeIndex > 0 ? (
            <button
              type="button"
              aria-label="Ảnh trước"
              onClick={() => onChangeIndex(activeIndex - 1)}
              className="absolute left-3 rounded-full bg-black/55 p-2 text-white hover:bg-black/75"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.7} />
            </button>
          ) : null}

          {activeIndex < memories.length - 1 ? (
            <button
              type="button"
              aria-label="Ảnh tiếp theo"
              onClick={() => onChangeIndex(activeIndex + 1)}
              className="absolute right-3 rounded-full bg-black/55 p-2 text-white hover:bg-black/75"
            >
              <ChevronRight className="h-5 w-5" strokeWidth={1.7} />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/8 px-5 py-3">
          <p className="text-sm text-[#57534E]">
            {memory.text ?? 'Không có chú thích'}
          </p>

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
                      ? 'border-[#C2410C] bg-[#FFF7ED] text-[#9A3412]'
                      : 'border-black/10 bg-white text-[#57534E] hover:bg-[#F7F6F2]'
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);

  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [selectedStopId, setSelectedStopId] = useState<string>('');
  const [caption, setCaption] = useState('');
  const [draggingOver, setDraggingOver] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const memoriesKey = useMemo(() => ['trips', 'memories', trip.id], [trip.id]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const { data: memories = [], isLoading, isError, refetch } = useQuery({
    queryKey: memoriesKey,
    queryFn: () => fetchTripMemoriesApi(trip.id),
  });

  const photoMemories = useMemo(
    () => memories.filter((item) => item.kind === 'photo' && item.hasPhoto),
    [memories],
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
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (memoryId: string) => deleteMemoryApi(trip.id, memoryId),
    onSuccess: () => {
      setLightboxIndex(null);
      void queryClient.invalidateQueries({ queryKey: memoriesKey });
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
        });

        patchQueueItem(localId, { stage: 'ready', error: null });
        void queryClient.invalidateQueries({ queryKey: memoriesKey });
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
    [memoriesKey, patchQueueItem, pollIntervalMs, queryClient, trip.id],
  );

  const enqueueFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) {
        return;
      }

      const stopSnapshot = selectedStopId;
      const captionSnapshot = caption.trim();

      const tasks = files.map((file) => {
        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const previewUrl =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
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
          );
        }
      };

      const workerCount = Math.min(UPLOAD_CONCURRENCY, tasks.length);
      for (let index = 0; index < workerCount; index += 1) {
        void runWorker();
      }
    },
    [caption, processSingleFile, selectedStopId],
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
      <section className="rounded-2xl border border-black/8 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/6 pb-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#1A1917]">
              Tải nhiều ảnh lên album chuyến đi
            </h2>
            <p className="mt-0.5 text-xs text-[#78716C]">
              Ảnh được tải trực tiếp lên kho lưu trữ và nén/tạo ảnh thu nhỏ chạy
              nền qua RabbitMQ — bạn có thể chọn nhiều ảnh và tiếp tục thao tác
              không cần chờ.
            </p>
          </div>
          <span className="font-mono text-xs text-[#78716C] tabular-nums">
            JPEG / PNG / WebP · tối đa 10 MB
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <select
            aria-label="Gắn ảnh với địa điểm"
            value={selectedStopId}
            onChange={(event) => setSelectedStopId(event.target.value)}
            className="rounded-lg border border-black/12 bg-white px-3 py-2 text-sm text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
          >
            <option value="">Ảnh chung của chuyến đi (không gắn điểm)</option>
            {allStops.map((stop) => (
              <option key={stop.id} value={stop.id}>
                {stop.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            maxLength={500}
            value={caption}
            onChange={(event) => setCaption(event.target.value)}
            placeholder="Chú thích chung cho lô ảnh (tuỳ chọn)"
            aria-label="Chú thích ảnh"
            className="rounded-lg border border-black/12 bg-white px-3 py-2 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none"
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
              ? 'border-[#C2410C] bg-[#FFF7ED]'
              : 'border-black/15 bg-[#F7F6F2]/60'
          }`}
        >
          <Upload className="h-6 w-6 text-[#C2410C]" strokeWidth={1.6} />
          <p className="mt-2 text-sm font-medium text-[#1A1917]">
            Kéo thả nhiều ảnh vào đây hoặc chọn từ máy
          </p>
          <p className="mt-0.5 text-xs text-[#78716C]">
            Tải song song tối đa 3 ảnh cùng lúc, tự động xoá EXIF và tạo ảnh thu
            nhỏ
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
            className="mt-4 rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#9A3412]"
          >
            Chọn nhiều ảnh
          </button>
        </div>

        {queue.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#57534E]">
              <span className="font-mono tabular-nums">
                Hàng đợi: {activeCount} đang chạy · {completedCount}/
                {queue.length} hoàn tất
              </span>
              {activeCount === 0 ? (
                <button
                  type="button"
                  onClick={() => setQueue([])}
                  className="text-xs font-medium text-[#78716C] hover:text-[#1A1917]"
                >
                  Ẩn danh sách
                </button>
              ) : null}
            </div>

            <ul className="space-y-2">
              {queue.map((item) => (
                <li
                  key={item.localId}
                  className="flex items-center gap-3 rounded-lg border border-black/8 bg-[#F7F6F2]/50 p-2.5"
                >
                  {item.previewUrl ? (
                    <img
                      src={item.previewUrl}
                      alt={item.fileName}
                      className="h-10 w-10 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#EFEDE6]">
                      <ImageIcon className="h-4 w-4 text-[#78716C]" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-[#1A1917]">
                        {item.fileName}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums">
                        {item.stage === 'queued' && (
                          <span className="text-[#78716C]">Đang chờ</span>
                        )}
                        {item.stage === 'uploading' && (
                          <span className="text-[#C2410C]">
                            Tải lên {item.progress}%
                          </span>
                        )}
                        {item.stage === 'processing' && (
                          <span className="inline-flex items-center gap-1 text-[#C2410C]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Đang nén nền
                          </span>
                        )}
                        {item.stage === 'ready' && (
                          <span className="inline-flex items-center gap-1 text-[#15803D]">
                            <CheckCircle2 className="h-3 w-3" />
                            Sẵn sàng
                          </span>
                        )}
                        {item.stage === 'failed' && (
                          <span className="text-[#B91C1C]">Lỗi</span>
                        )}
                      </span>
                    </div>

                    {item.stage === 'uploading' ||
                    item.stage === 'processing' ? (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/8">
                        <div
                          className="h-full rounded-full bg-[#C2410C] transition-[width] duration-150"
                          style={{
                            width: `${item.stage === 'processing' ? 100 : item.progress}%`,
                          }}
                        />
                      </div>
                    ) : null}

                    {item.error ? (
                      <p className="text-[11px] text-[#B91C1C]">{item.error}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#1A1917]">
            Album chuyến đi
          </h2>
          <span className="font-mono text-xs text-[#78716C] tabular-nums">
            {photoMemories.length} ảnh
          </span>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="aspect-[4/3] rounded-xl border border-black/6 bg-white"
              />
            ))}
          </div>
        ) : isError ? (
          <div className="flex items-center gap-3 rounded-xl border border-[#B91C1C]/20 bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.6} />
            <span>Không tải được album ảnh.</span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="underline"
            >
              Thử lại
            </button>
          </div>
        ) : photoMemories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/12 bg-white p-10 text-center">
            <p className="text-sm font-medium text-[#1A1917]">
              Chưa có ảnh nào trong chuyến đi
            </p>
            <p className="mt-1 text-xs text-[#78716C]">
              Tải lô ảnh đầu tiên lên phía trên để chia sẻ cùng cả nhóm.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {photoMemories.map((memory, index) => (
              <PhotoGridCard
                key={memory.id}
                tripId={trip.id}
                memory={memory}
                onOpen={() => setLightboxIndex(index)}
              />
            ))}
          </div>
        )}
      </section>

      {lightboxIndex !== null ? (
        <PhotoLightbox
          tripId={trip.id}
          memories={photoMemories}
          activeIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onChangeIndex={setLightboxIndex}
          onReact={(memoryId, emoji) =>
            reactMutation.mutate({ memoryId, emoji })
          }
          onDelete={(memoryId) => deleteMutation.mutate(memoryId)}
          deleting={deleteMutation.isPending}
        />
      ) : null}
    </div>
  );
};
