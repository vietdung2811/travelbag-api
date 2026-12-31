import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BedDouble,
  Calendar,
  Car,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  MapPin,
  Paperclip,
  Pencil,
  Plane,
  Plus,
  RefreshCw,
  ShieldCheck,
  Tag,
  Ticket,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import { fetchWithOfflineFallback } from '../../lib/offline-cache';
import { formatDateVi } from '../../lib/trip-utils';
import { useDialogFocus } from '../../lib/use-dialog-focus';
import { usePwaStatus } from '../../lib/use-pwa-status';
import type {
  BookingAttachment,
  BookingStatus,
  BookingType,
  BookingVisibility,
  CreateBookingInput,
  TripBooking,
  TripDetail,
  UpdateBookingInput,
} from '../../types/api';
import { useAuth } from '../auth/auth-store';
import {
  BOOKING_STATUS_LABELS,
  BOOKING_TYPE_LABELS,
  BOOKING_TYPE_ORDER,
  BOOKING_VISIBILITY_LABELS,
  MAX_BOOKING_ATTACHMENTS,
  MAX_BOOKING_FILE_BYTES,
  SUPPORTED_BOOKING_FILE_TYPES,
  createBookingApi,
  deleteBookingApi,
  fetchBookingAttachmentContentApi,
  fetchTripBookingsApi,
  formatFileSizeKb,
  maskConfirmationCode,
  removeBookingAttachmentApi,
  updateBookingApi,
  uploadEncryptedBookingAttachmentApi,
} from './bookings-api';

const bookingErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return error instanceof Error && error.message
      ? error.message
      : 'Không thể cập nhật vé / đặt chỗ lúc này. Vui lòng thử lại.';
  }
  switch (error.code) {
    case 'BOOKING_OWNER_REQUIRED':
      return 'Thành viên chỉ có thể sửa hoặc xoá vé do chính mình thêm.';
    case 'BOOKING_CREATOR_REQUIRED':
      return 'Chỉ người tạo vé mới có thể đổi quyền riêng tư của vé này.';
    case 'INVALID_BOOKING_RANGE':
      return 'Ngày hoặc giờ kết thúc cần sau thời điểm bắt đầu.';
    case 'BOOKING_ATTACHMENTS_FULL':
      return `Mỗi vé chỉ đính kèm tối đa ${MAX_BOOKING_ATTACHMENTS} tệp.`;
    case 'INVALID_ATTACHMENT_CONTENT':
      return 'Nội dung tệp không khớp với định dạng PDF hoặc ảnh hợp lệ.';
    case 'ATTACHMENT_TOO_LARGE':
      return 'Dung lượng mỗi tệp tối đa 10 MB.';
    case 'STORAGE_NOT_CONFIGURED':
      return 'Kho lưu trữ tệp R2 chưa được bật trên máy chủ.';
    default:
      return error.message;
  }
};

export const BookingTypeIcon = ({
  type,
  className = 'size-4 shrink-0',
}: {
  type: BookingType;
  className?: string;
}) => {
  switch (type) {
    case 'flight':
      return (
        <Plane
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'hotel':
      return (
        <BedDouble
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'train':
      return (
        <TrainFront
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'car':
      return (
        <Car
          className={className}
          strokeWidth={1.5}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'ticket':
      return (
        <Ticket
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

const AttachmentPreviewModal = ({
  preview,
  onClose,
}: {
  preview: { url: string; fileName: string } | null;
  onClose: () => void;
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus({ open: Boolean(preview), containerRef, onClose });

  if (!preview) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Xem tệp vé ${preview.fileName}`}
        tabIndex={-1}
        className="tb-popover flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/8 bg-paper/75 px-4 py-3">
          <p className="truncate text-sm font-medium text-ink">
            {preview.fileName}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <a
              href={preview.url}
              target="_blank"
              rel="noopener noreferrer"
              download={preview.fileName}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink"
            >
              <Download
                className="size-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Tải về</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem trước tệp vé"
              className="inline-flex size-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-black/6 hover:text-ink"
            >
              <X
                className="size-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto overscroll-contain bg-paper p-4">
          <img
            src={preview.url}
            alt={preview.fileName}
            className="tb-content-image max-h-[72dvh] w-auto rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  );
};

export const BookingsTab = ({
  trip,
  highlightedBookingId,
}: {
  trip: TripDetail;
  highlightedBookingId?: string | null;
}) => {
  const { user } = useAuth();
  const { isOnline } = usePwaStatus();
  const queryClient = useQueryClient();
  const toast = useToast();

  const bookingsKey = useMemo(() => ['trips', 'bookings', trip.id], [trip.id]);

  const [typeFilter, setTypeFilter] = useState<BookingType | 'all'>('all');
  const [formOpen, setFormOpen] = useState(false);

  const [type, setType] = useState<BookingType>('flight');
  const [status, setStatus] = useState<BookingStatus>('confirmed');
  const [visibility, setVisibility] = useState<BookingVisibility>('group');
  const [title, setTitle] = useState('');
  const [providerName, setProviderName] = useState('');
  const [confirmationCode, setConfirmationCode] = useState('');
  const [startDate, setStartDate] = useState(trip.startDate);
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [note, setNote] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editType, setEditType] = useState<BookingType>('flight');
  const [editStatus, setEditStatus] = useState<BookingStatus>('confirmed');
  const [editVisibility, setEditVisibility] =
    useState<BookingVisibility>('group');
  const [editCanChangeVisibility, setEditCanChangeVisibility] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editProviderName, setEditProviderName] = useState('');
  const [editConfirmationCode, setEditConfirmationCode] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editReferenceUrl, setEditReferenceUrl] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editVersion, setEditVersion] = useState(1);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [revealedCodes, setRevealedCodes] = useState<Record<string, boolean>>(
    {},
  );
  const [uploadingBookingId, setUploadingBookingId] = useState<string | null>(
    null,
  );
  const [uploadProgress, setUploadProgress] = useState(0);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(
    null,
  );
  const [imagePreview, setImagePreview] = useState<{
    url: string;
    fileName: string;
    isObjectUrl?: boolean;
  } | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (imagePreview?.isObjectUrl) {
        URL.revokeObjectURL(imagePreview.url);
      }
    };
  }, [imagePreview]);

  const {
    data: bookings = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: bookingsKey,
    queryFn: () =>
      fetchWithOfflineFallback(user?.id, `trip-bookings:${trip.id}`, () =>
        fetchTripBookingsApi(trip.id),
      ),
  });

  useEffect(() => {
    if (!highlightedBookingId) {
      return;
    }
    const element = document.querySelector(
      `[data-booking-id="${highlightedBookingId}"]`,
    );
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedBookingId, bookings.length]);

  const handleMutationError = (error: unknown) => {
    if (error instanceof ApiClientError && error.status === 409) {
      const versionNote = error.currentVersion
        ? ` (phiên bản hiện tại v${error.currentVersion})`
        : '';
      setConflictMessage(
        `Thông tin vé vừa được thành viên khác cập nhật${versionNote}. Tải lại bản mới nhất trước khi chỉnh sửa tiếp.`,
      );
      setErrorMessage(null);
      return;
    }
    setErrorMessage(bookingErrorMessage(error));
  };

  const createMutation = useMutation({
    mutationFn: (payload: CreateBookingInput) =>
      createBookingApi(trip.id, payload),
    onSuccess: () => {
      setTitle('');
      setProviderName('');
      setConfirmationCode('');
      setStartTime('');
      setEndDate('');
      setEndTime('');
      setLocation('');
      setReferenceUrl('');
      setNote('');
      setVisibility('group');
      setFormOpen(false);
      setErrorMessage(null);
      setConflictMessage(null);
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast.success('Đã thêm vé / đặt chỗ mới.');
    },
    onError: handleMutationError,
  });

  const updateMutation = useMutation({
    mutationFn: (params: { bookingId: string; input: UpdateBookingInput }) =>
      updateBookingApi(trip.id, params.bookingId, params.input),
    onSuccess: () => {
      setEditingId(null);
      setErrorMessage(null);
      setConflictMessage(null);
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast.success('Đã cập nhật thông tin vé.');
    },
    onError: handleMutationError,
  });

  const deleteMutation = useMutation({
    mutationFn: (bookingId: string) => deleteBookingApi(trip.id, bookingId),
    onSuccess: () => {
      setErrorMessage(null);
      setConflictMessage(null);
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast.info('Đã xoá vé / đặt chỗ.');
    },
    onError: handleMutationError,
  });

  const removeAttachmentMutation = useMutation({
    mutationFn: (params: { bookingId: string; attachmentId: string }) =>
      removeBookingAttachmentApi(
        trip.id,
        params.bookingId,
        params.attachmentId,
      ),
    onSuccess: () => {
      setErrorMessage(null);
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast.info('Đã gỡ tệp đính kèm.');
    },
    onError: handleMutationError,
  });

  const filteredBookings = useMemo(
    () =>
      typeFilter === 'all'
        ? bookings
        : bookings.filter((item) => item.type === typeFilter),
    [bookings, typeFilter],
  );

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    if (!title.trim()) {
      setErrorMessage('Vui lòng nhập tên vé hoặc đặt chỗ.');
      return;
    }
    createMutation.mutate({
      type,
      status,
      visibility,
      title: title.trim(),
      providerName: providerName.trim() || null,
      confirmationCode: confirmationCode.trim().toUpperCase() || null,
      startDate: startDate || null,
      startTime: startTime || null,
      endDate: endDate || null,
      endTime: endTime || null,
      location: location.trim() || null,
      referenceUrl: referenceUrl.trim() || null,
      note: note.trim() || null,
    });
  };

  const startEditing = (booking: TripBooking) => {
    setEditingId(booking.id);
    setEditType(booking.type);
    setEditStatus(booking.status);
    setEditVisibility(booking.visibility ?? 'group');
    setEditCanChangeVisibility(booking.createdBy === user?.id);
    setEditTitle(booking.title);
    setEditProviderName(booking.providerName ?? '');
    setEditConfirmationCode(booking.confirmationCode ?? '');
    setEditStartDate(booking.startDate ?? '');
    setEditStartTime(booking.startTime ?? '');
    setEditEndDate(booking.endDate ?? '');
    setEditEndTime(booking.endTime ?? '');
    setEditLocation(booking.location ?? '');
    setEditReferenceUrl(booking.referenceUrl ?? '');
    setEditNote(booking.note ?? '');
    setEditVersion(booking.version);
    setErrorMessage(null);
  };

  const handleEditSubmit = (event: FormEvent, bookingId: string) => {
    event.preventDefault();
    setErrorMessage(null);
    if (!editTitle.trim()) {
      setErrorMessage('Tên vé / đặt chỗ không được để trống.');
      return;
    }
    updateMutation.mutate({
      bookingId,
      input: {
        type: editType,
        status: editStatus,
        ...(editCanChangeVisibility ? { visibility: editVisibility } : {}),
        title: editTitle.trim(),
        providerName: editProviderName.trim() || null,
        confirmationCode: editConfirmationCode.trim().toUpperCase() || null,
        startDate: editStartDate || null,
        startTime: editStartTime || null,
        endDate: editEndDate || null,
        endTime: editEndTime || null,
        location: editLocation.trim() || null,
        referenceUrl: editReferenceUrl.trim() || null,
        note: editNote.trim() || null,
        expectedVersion: editVersion,
      },
    });
  };

  const handleCopyCode = async (bookingId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(bookingId);
      toast.success('Đã sao chép mã đặt chỗ vào bộ nhớ tạm.');
      window.setTimeout(() => {
        setCopiedId((current) => (current === bookingId ? null : current));
      }, 2000);
    } catch {
      toast.error('Không thể sao chép tự động trên trình duyệt này.');
    }
  };

  const toggleRevealCode = (bookingId: string) => {
    setRevealedCodes((prev) => ({
      ...prev,
      [bookingId]: !prev[bookingId],
    }));
  };

  const handleAttachmentUpload = async (
    bookingId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setErrorMessage(null);
    if (
      !SUPPORTED_BOOKING_FILE_TYPES.includes(
        file.type as (typeof SUPPORTED_BOOKING_FILE_TYPES)[number],
      )
    ) {
      setErrorMessage('Chỉ hỗ trợ tệp PDF, JPEG, PNG hoặc WebP.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_BOOKING_FILE_BYTES) {
      setErrorMessage('Dung lượng mỗi tệp tối đa 10 MB.');
      return;
    }

    setUploadingBookingId(bookingId);
    setUploadProgress(0);
    try {
      await uploadEncryptedBookingAttachmentApi(
        trip.id,
        bookingId,
        file,
        setUploadProgress,
      );
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast.success(`Đã mã hoá và đính kèm ${file.name}.`);
    } catch (error) {
      setErrorMessage(bookingErrorMessage(error));
    } finally {
      setUploadingBookingId(null);
      setUploadProgress(0);
    }
  };

  const handleOpenAttachment = async (
    bookingId: string,
    attachment: BookingAttachment,
  ) => {
    if (!isOnline) {
      toast.info('Cần có mạng để tải tệp vé gốc từ kho lưu trữ.');
      return;
    }
    setOpeningAttachmentId(attachment.id);
    setErrorMessage(null);
    try {
      const { blob } = await fetchBookingAttachmentContentApi(
        trip.id,
        bookingId,
        attachment.id,
      );
      const objectUrl = URL.createObjectURL(blob);
      if (attachment.contentType.startsWith('image/')) {
        setImagePreview({
          url: objectUrl,
          fileName: attachment.fileName,
          isObjectUrl: true,
        });
      } else {
        const opened = window.open(objectUrl, '_blank', 'noopener,noreferrer');
        if (!opened) {
          const anchor = document.createElement('a');
          anchor.href = objectUrl;
          anchor.download = attachment.fileName;
          anchor.click();
        }
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      }
    } catch (error) {
      setErrorMessage(bookingErrorMessage(error));
    } finally {
      setOpeningAttachmentId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl leading-[1.2] font-medium tracking-[-0.015em] text-ink">
            Kho vé & Đặt chỗ
          </h2>
          <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
            Lưu mã đặt chỗ, giờ bay, xác nhận khách sạn và tệp PDF/ảnh vé để mở
            nhanh ngay cả khi yếu sóng
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline}
          onClick={() => setFormOpen((prev) => !prev)}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent py-2 ps-3 pe-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          <Plus
            className="size-3.5 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>{formOpen ? 'Đóng biểu mẫu' : 'Thêm vé / đặt chỗ'}</span>
        </button>
      </div>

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
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent py-1.5 ps-2.5 pe-3 text-xs font-medium text-white hover:bg-accent-hover"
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

      {formOpen ? (
        <section className="tb-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-ink">
            Thêm vé hoặc xác nhận đặt chỗ
          </h3>
          <form onSubmit={handleCreateSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <label
                  htmlFor="booking-type"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Loại vé
                </label>
                <select
                  id="booking-type"
                  aria-label="Loại vé"
                  value={type}
                  onChange={(event) =>
                    setType(event.target.value as BookingType)
                  }
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                >
                  {BOOKING_TYPE_ORDER.map((item) => (
                    <option key={item} value={item}>
                      {BOOKING_TYPE_LABELS[item]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label
                  htmlFor="booking-title"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Tên vé / Đặt chỗ *
                </label>
                <input
                  id="booking-title"
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="VD: Vietnam Airlines VN214 — HAN → DLI"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="booking-code"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Mã đặt chỗ (PNR)
                </label>
                <input
                  id="booking-code"
                  type="text"
                  maxLength={64}
                  value={confirmationCode}
                  onChange={(event) => setConfirmationCode(event.target.value)}
                  placeholder="8K9P2L"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base uppercase text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <label
                  htmlFor="booking-provider"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Hãng / Nhà cung cấp
                </label>
                <input
                  id="booking-provider"
                  type="text"
                  maxLength={120}
                  value={providerName}
                  onChange={(event) => setProviderName(event.target.value)}
                  placeholder="Vietnam Airlines, Agoda, Ana Mandara…"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="booking-location"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Địa điểm / Nhà ga / Địa chỉ
                </label>
                <input
                  id="booking-location"
                  type="text"
                  maxLength={200}
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="Nhà ga T1, Nội Bài"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="booking-status"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Trạng thái
                </label>
                <select
                  id="booking-status"
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as BookingStatus)
                  }
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                >
                  <option value="confirmed">Đã xác nhận</option>
                  <option value="pending">Chờ xác nhận</option>
                  <option value="cancelled">Đã huỷ</option>
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="booking-visibility"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Quyền xem
                </label>
                <select
                  id="booking-visibility"
                  aria-label="Quyền xem"
                  value={visibility}
                  onChange={(event) =>
                    setVisibility(event.target.value as BookingVisibility)
                  }
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                >
                  <option value="group">
                    {BOOKING_VISIBILITY_LABELS.group}
                  </option>
                  <option value="private">
                    {BOOKING_VISIBILITY_LABELS.private}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1">
                <label
                  htmlFor="booking-start-date"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Ngày bắt đầu
                </label>
                <input
                  id="booking-start-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-2 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="booking-start-time"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Giờ bắt đầu
                </label>
                <input
                  id="booking-start-time"
                  type="time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-2 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="booking-end-date"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Ngày kết thúc
                </label>
                <input
                  id="booking-end-date"
                  type="date"
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                  className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-2 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="booking-end-time"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Giờ kết thúc
                </label>
                <input
                  id="booking-end-time"
                  type="time"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-2 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="booking-url"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Liên kết đặt chỗ (tuỳ chọn)
                </label>
                <input
                  id="booking-url"
                  type="url"
                  maxLength={1000}
                  value={referenceUrl}
                  onChange={(event) => setReferenceUrl(event.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="booking-note"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Ghi chú (hành lý, số phòng, cửa ra tàu bay…)
                </label>
                <input
                  id="booking-note"
                  type="text"
                  maxLength={1000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Hành lý ký gửi 23 kg, check-in trước 90 phút"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="inline-flex items-start gap-1.5 text-[11px] leading-normal text-ink-muted">
                <ShieldCheck
                  className="mt-0.5 size-3.5 shrink-0 text-accent"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  Mã đặt chỗ và tệp vé được mã hoá trước khi lưu. Không tải ảnh
                  CCCD, hộ chiếu hoặc thẻ ngân hàng.
                </span>
              </p>
              <div className="flex shrink-0 justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-black/12 bg-surface px-3.5 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-paper"
                >
                  Huỷ
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Đang lưu…' : 'Lưu vào kho vé'}
                </button>
              </div>
            </div>
          </form>
        </section>
      ) : null}

      <div className="tb-scrollbar-none flex items-center gap-2 overflow-x-auto pb-1">
        <div className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-black/5 p-0.5 text-xs">
          <button
            type="button"
            aria-pressed={typeFilter === 'all'}
            onClick={() => setTypeFilter('all')}
            className={`rounded-[6px] px-2.5 py-1 font-medium whitespace-nowrap tabular-nums transition-colors ${
              typeFilter === 'all'
                ? 'bg-surface text-ink shadow-2xs'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Tất cả ({bookings.length})
          </button>
          {BOOKING_TYPE_ORDER.map((itemType) => {
            const count = bookings.filter((b) => b.type === itemType).length;
            if (count === 0) {
              return null;
            }
            return (
              <button
                key={itemType}
                type="button"
                aria-pressed={typeFilter === itemType}
                onClick={() => setTypeFilter(itemType)}
                className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 font-medium whitespace-nowrap tabular-nums transition-colors ${
                  typeFilter === itemType
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <BookingTypeIcon
                  type={itemType}
                  className="size-3 shrink-0 text-ink-muted"
                />
                <span>
                  {BOOKING_TYPE_LABELS[itemType]} ({count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <div className="tb-card h-32 rounded-2xl p-5" />
          <div className="tb-card h-32 rounded-2xl p-5" />
        </div>
      ) : isError ? (
        <div className="flex items-center gap-3 rounded-2xl border border-danger/20 bg-danger-soft p-5 text-sm text-danger">
          <span>Không tải được danh sách vé & đặt chỗ.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline [text-underline-position:from-font] decoration-from-font"
          >
            Thử lại
          </button>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-black/15 bg-surface/80 p-10 text-center">
          <p className="text-sm font-medium text-ink">
            Chưa có vé hoặc đặt chỗ nào
          </p>
          <p className="mx-auto mt-1.5 max-w-[46ch] text-xs leading-normal text-pretty text-ink-muted">
            Lưu vé máy bay, đặt phòng khách sạn, vé tàu xe cùng mã PNR và tệp
            PDF/ảnh QR để cả nhóm mở nhanh khi ra sân bay hoặc check-in
          </p>
          {isOnline && !formOpen ? (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent py-2 ps-3 pe-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
            >
              <Plus
                className="size-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Thêm vé đầu tiên</span>
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="space-y-3.5">
          {filteredBookings.map((booking) => {
            const isHighlighted = highlightedBookingId === booking.id;
            const isEditing = editingId === booking.id;
            const isUploadingThis = uploadingBookingId === booking.id;
            const canUploadMore =
              booking.canEdit &&
              isOnline &&
              booking.attachments.length < MAX_BOOKING_ATTACHMENTS;

            if (isEditing) {
              return (
                <li
                  key={booking.id}
                  data-booking-id={booking.id}
                  className="tb-card rounded-2xl p-5"
                >
                  <form
                    onSubmit={(event) => handleEditSubmit(event, booking.id)}
                    className="space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <select
                        aria-label="Sửa loại vé"
                        value={editType}
                        onChange={(event) =>
                          setEditType(event.target.value as BookingType)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                      >
                        {BOOKING_TYPE_ORDER.map((item) => (
                          <option key={item} value={item}>
                            {BOOKING_TYPE_LABELS[item]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        maxLength={160}
                        aria-label="Sửa tên vé"
                        value={editTitle}
                        onChange={(event) => setEditTitle(event.target.value)}
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:col-span-2 sm:text-sm"
                      />
                      <input
                        type="text"
                        maxLength={64}
                        aria-label="Sửa mã đặt chỗ"
                        placeholder="Mã đặt chỗ"
                        value={editConfirmationCode}
                        onChange={(event) =>
                          setEditConfirmationCode(event.target.value)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base uppercase text-ink focus:border-accent focus:outline-none sm:text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <input
                        type="text"
                        maxLength={120}
                        placeholder="Hãng / Nhà cung cấp"
                        value={editProviderName}
                        onChange={(event) =>
                          setEditProviderName(event.target.value)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                      />
                      <input
                        type="text"
                        maxLength={200}
                        placeholder="Địa điểm / Nhà ga"
                        value={editLocation}
                        onChange={(event) =>
                          setEditLocation(event.target.value)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                      />
                      <select
                        aria-label="Sửa trạng thái vé"
                        value={editStatus}
                        onChange={(event) =>
                          setEditStatus(event.target.value as BookingStatus)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                      >
                        <option value="confirmed">Đã xác nhận</option>
                        <option value="pending">Chờ xác nhận</option>
                        <option value="cancelled">Đã huỷ</option>
                      </select>
                      {editCanChangeVisibility ? (
                        <select
                          aria-label="Sửa quyền xem"
                          value={editVisibility}
                          onChange={(event) =>
                            setEditVisibility(
                              event.target.value as BookingVisibility,
                            )
                          }
                          className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                        >
                          <option value="group">
                            {BOOKING_VISIBILITY_LABELS.group}
                          </option>
                          <option value="private">
                            {BOOKING_VISIBILITY_LABELS.private}
                          </option>
                        </select>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <input
                        type="date"
                        aria-label="Sửa ngày bắt đầu"
                        value={editStartDate}
                        onChange={(event) =>
                          setEditStartDate(event.target.value)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                      />
                      <input
                        type="time"
                        aria-label="Sửa giờ bắt đầu"
                        value={editStartTime}
                        onChange={(event) =>
                          setEditStartTime(event.target.value)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                      />
                      <input
                        type="date"
                        aria-label="Sửa ngày kết thúc"
                        value={editEndDate}
                        onChange={(event) => setEditEndDate(event.target.value)}
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                      />
                      <input
                        type="time"
                        aria-label="Sửa giờ kết thúc"
                        value={editEndTime}
                        onChange={(event) => setEditEndTime(event.target.value)}
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base tabular-nums focus:border-accent focus:outline-none sm:text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="url"
                        maxLength={1000}
                        placeholder="Liên kết đặt chỗ (https://...)"
                        value={editReferenceUrl}
                        onChange={(event) =>
                          setEditReferenceUrl(event.target.value)
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                      />
                      <input
                        type="text"
                        maxLength={1000}
                        placeholder="Ghi chú"
                        value={editNote}
                        onChange={(event) => setEditNote(event.target.value)}
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                      />
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg border border-black/12 bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-paper"
                      >
                        Huỷ
                      </button>
                      <button
                        type="submit"
                        disabled={updateMutation.isPending}
                        className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
                      >
                        Lưu thay đổi
                      </button>
                    </div>
                  </form>
                </li>
              );
            }

            return (
              <li
                key={booking.id}
                data-testid="booking-card"
                data-booking-id={booking.id}
                className={`tb-card rounded-2xl p-5 transition-colors ${
                  isHighlighted ? 'border-accent/70 bg-accent-soft/30' : ''
                } ${booking.status === 'cancelled' ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent ring-1 ring-accent/20">
                      <BookingTypeIcon
                        type={booking.type}
                        className="size-4 shrink-0"
                      />
                    </span>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base leading-[1.3] font-semibold text-ink">
                          {booking.title}
                        </h3>
                        <span className="rounded-md bg-subtle px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-ink-secondary">
                          {BOOKING_TYPE_LABELS[booking.type]}
                        </span>
                        {booking.visibility === 'private' ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-black/5 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-ink-secondary">
                            <Lock
                              className="size-3 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Chỉ mình tôi</span>
                          </span>
                        ) : null}
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                            booking.status === 'confirmed'
                              ? 'bg-success-soft text-success'
                              : booking.status === 'pending'
                                ? 'bg-warning-soft text-warning'
                                : 'bg-subtle text-ink-muted line-through'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`size-1.5 shrink-0 rounded-full ${
                              booking.status === 'confirmed'
                                ? 'bg-success'
                                : booking.status === 'pending'
                                  ? 'bg-warning'
                                  : 'bg-ink-muted'
                            }`}
                          />
                          {BOOKING_STATUS_LABELS[booking.status]}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                        {booking.providerName ? (
                          <span className="font-medium text-ink">
                            {booking.providerName}
                          </span>
                        ) : null}
                        {booking.startDate ? (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Calendar
                              className="size-3.5 shrink-0 text-ink-muted"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span>
                              {formatDateVi(booking.startDate)}
                              {booking.startTime ? ` ${booking.startTime}` : ''}
                              {booking.endDate &&
                              booking.endDate !== booking.startDate
                                ? ` – ${formatDateVi(booking.endDate)}${booking.endTime ? ` ${booking.endTime}` : ''}`
                                : booking.endTime
                                  ? ` – ${booking.endTime}`
                                  : ''}
                            </span>
                          </span>
                        ) : null}
                        {booking.location ? (
                          <span className="inline-flex items-center gap-1 text-ink-muted">
                            <MapPin
                              className="size-3.5 shrink-0"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span>{booking.location}</span>
                          </span>
                        ) : null}
                      </div>

                      {booking.note ? (
                        <p className="max-w-[64ch] text-xs leading-relaxed text-pretty break-words text-ink-secondary">
                          {booking.note}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                        <span>Thêm bởi {booking.createdByName}</span>
                        {booking.referenceUrl ? (
                          <a
                            href={booking.referenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover"
                          >
                            <ExternalLink
                              className="size-3 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Mở trang đặt chỗ</span>
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                    {booking.confirmationCode ? (
                      <div className="flex items-center gap-2 rounded-xl border border-dashed border-accent/35 bg-paper px-3 py-2">
                        <div className="text-start">
                          <span className="block text-[10px] font-medium text-ink-muted">
                            Mã đặt chỗ
                          </span>
                          <span
                            data-testid="booking-confirmation-code"
                            className="font-mono text-sm font-semibold tracking-wider text-ink tabular-nums"
                          >
                            {revealedCodes[booking.id]
                              ? booking.confirmationCode
                              : maskConfirmationCode(booking.confirmationCode)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleRevealCode(booking.id)}
                          aria-label={
                            revealedCodes[booking.id]
                              ? `Ẩn mã đặt chỗ của ${booking.title}`
                              : `Hiện mã đặt chỗ của ${booking.title}`
                          }
                          aria-pressed={Boolean(revealedCodes[booking.id])}
                          className="inline-flex size-7 items-center justify-center rounded-lg bg-surface text-ink-secondary shadow-2xs transition-colors hover:text-ink"
                        >
                          {revealedCodes[booking.id] ? (
                            <EyeOff
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          ) : (
                            <Eye
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyCode(
                              booking.id,
                              booking.confirmationCode!,
                            )
                          }
                          aria-label={`Sao chép mã đặt chỗ của ${booking.title}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-surface px-2 py-1 text-[11px] font-medium text-ink-secondary shadow-2xs transition-colors hover:text-ink"
                        >
                          {copiedId === booking.id ? (
                            <>
                              <Check
                                className="size-3 shrink-0 text-success"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              <span className="text-success">Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy
                                className="size-3 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Sao chép</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : null}

                    {booking.canEdit && isOnline ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditing(booking)}
                          aria-label={`Sửa ${booking.title}`}
                          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-black/5 hover:text-ink"
                        >
                          <Pencil
                            className="size-3.5 shrink-0"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(booking.id)}
                          aria-label={`Xoá ${booking.title}`}
                          className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                        >
                          <Trash2
                            className="size-3.5 shrink-0"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>

                {booking.attachments.length > 0 || canUploadMore ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-dashed border-black/8 pt-3">
                    {booking.attachments.map((attachment) => {
                      const isImage =
                        attachment.contentType.startsWith('image/');
                      const isOpening = openingAttachmentId === attachment.id;
                      return (
                        <div
                          key={attachment.id}
                          data-testid="booking-attachment-chip"
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-black/8 bg-paper px-2.5 py-1.5 text-xs"
                        >
                          <button
                            type="button"
                            disabled={isOpening}
                            onClick={() =>
                              void handleOpenAttachment(booking.id, attachment)
                            }
                            className="inline-flex min-w-0 items-center gap-1.5 text-start font-medium text-ink transition-colors hover:text-accent disabled:opacity-60"
                          >
                            {isOpening ? (
                              <Loader2
                                className="size-3.5 shrink-0 animate-spin text-accent"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : isImage ? (
                              <ImageIcon
                                className="size-3.5 shrink-0 text-accent"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                            ) : (
                              <FileText
                                className="size-3.5 shrink-0 text-accent"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                            )}
                            <span className="max-w-[180px] truncate">
                              {attachment.fileName}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-ink-muted tabular-nums">
                              {formatFileSizeKb(attachment.sizeBytes)}
                            </span>
                          </button>

                          {booking.canEdit && isOnline ? (
                            <button
                              type="button"
                              disabled={removeAttachmentMutation.isPending}
                              onClick={() =>
                                removeAttachmentMutation.mutate({
                                  bookingId: booking.id,
                                  attachmentId: attachment.id,
                                })
                              }
                              aria-label={`Gỡ tệp ${attachment.fileName}`}
                              className="ms-0.5 rounded p-0.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger"
                            >
                              <X
                                className="size-3 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          ) : null}
                        </div>
                      );
                    })}

                    {canUploadMore ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-black/15 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-accent/40 hover:text-accent">
                          {isUploadingThis ? (
                            <>
                              <Loader2
                                className="size-3.5 shrink-0 animate-spin text-accent"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span className="font-mono tabular-nums">
                                Đang mã hoá &amp; tải ({uploadProgress}%)…
                              </span>
                            </>
                          ) : (
                            <>
                              <Paperclip
                                className="size-3.5 shrink-0"
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                              <span>
                                Đính kèm vé ({booking.attachments.length}/
                                {MAX_BOOKING_ATTACHMENTS})
                              </span>
                            </>
                          )}
                          <input
                            type="file"
                            disabled={isUploadingThis}
                            accept="application/pdf,image/jpeg,image/png,image/webp"
                            aria-label={`Đính kèm tệp vé cho ${booking.title}`}
                            onChange={(event) =>
                              void handleAttachmentUpload(booking.id, event)
                            }
                            className="sr-only"
                          />
                        </label>
                        <span className="text-[11px] text-ink-muted">
                          Không tải CCCD, hộ chiếu hoặc thẻ ngân hàng
                        </span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <AttachmentPreviewModal
        preview={imagePreview}
        onClose={() => setImagePreview(null)}
      />
    </div>
  );
};
