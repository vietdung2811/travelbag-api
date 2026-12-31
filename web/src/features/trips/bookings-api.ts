import {
  ApiClientError,
  apiBlobRequest,
  apiRequest,
  buildApiUrl,
  getAccessToken,
  refreshSession,
} from '../../lib/api-client';
import type {
  ApiErrorPayload,
  BookingAttachmentUploadResponse,
  BookingAttachmentUrlResponse,
  BookingStatus,
  BookingType,
  BookingVisibility,
  CreateBookingInput,
  TripBooking,
  UpdateBookingInput,
} from '../../types/api';

export const BOOKING_TYPE_ORDER: BookingType[] = [
  'flight',
  'hotel',
  'train',
  'car',
  'ticket',
  'other',
];

export const BOOKING_TYPE_LABELS: Record<BookingType, string> = {
  flight: 'Chuyến bay',
  hotel: 'Khách sạn',
  train: 'Tàu / Xe',
  car: 'Thuê xe',
  ticket: 'Vé tham quan',
  other: 'Khác',
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: 'Đã xác nhận',
  pending: 'Chờ xác nhận',
  cancelled: 'Đã huỷ',
};

export const BOOKING_VISIBILITY_LABELS: Record<BookingVisibility, string> = {
  group: 'Chia sẻ cả nhóm',
  private: 'Chỉ mình tôi',
};

export const maskConfirmationCode = (code: string): string => {
  const trimmed = code.trim();
  if (trimmed.length <= 3) {
    return '•'.repeat(Math.max(3, trimmed.length));
  }
  const hiddenCount = Math.max(4, trimmed.length - 2);
  return `${'•'.repeat(hiddenCount)}${trimmed.slice(-2)}`;
};

export const MAX_BOOKING_ATTACHMENTS = 3;
export const MAX_BOOKING_FILE_BYTES = 10 * 1024 * 1024;
export const SUPPORTED_BOOKING_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const formatFileSizeKb = (bytes: number): string => {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export const fetchTripBookingsApi = (tripId: string) =>
  apiRequest<TripBooking[]>(`/v1/trips/${encodeURIComponent(tripId)}/bookings`);

export const createBookingApi = (tripId: string, input: CreateBookingInput) =>
  apiRequest<TripBooking>(`/v1/trips/${encodeURIComponent(tripId)}/bookings`, {
    method: 'POST',
    body: input,
  });

export const updateBookingApi = (
  tripId: string,
  bookingId: string,
  input: UpdateBookingInput,
) =>
  apiRequest<TripBooking>(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );

export const deleteBookingApi = (tripId: string, bookingId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}`,
    {
      method: 'DELETE',
    },
  );

export const initiateBookingAttachmentApi = (
  tripId: string,
  bookingId: string,
  input: { fileName: string; contentType: string; sizeBytes: number },
) =>
  apiRequest<BookingAttachmentUploadResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}/attachments/upload`,
    {
      method: 'POST',
      body: input,
    },
  );

export const confirmBookingAttachmentApi = (
  tripId: string,
  bookingId: string,
  input: {
    attachmentId: string;
    key: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
  },
) =>
  apiRequest<TripBooking>(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}/attachments/complete`,
    {
      method: 'POST',
      body: input,
    },
  );

export const fetchBookingAttachmentUrlApi = (
  tripId: string,
  bookingId: string,
  attachmentId: string,
) =>
  apiRequest<BookingAttachmentUrlResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}/attachments/${encodeURIComponent(attachmentId)}/url`,
  );

export const removeBookingAttachmentApi = (
  tripId: string,
  bookingId: string,
  attachmentId: string,
) =>
  apiRequest<TripBooking>(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}/attachments/${encodeURIComponent(attachmentId)}`,
    {
      method: 'DELETE',
    },
  );

export const fetchBookingAttachmentContentApi = (
  tripId: string,
  bookingId: string,
  attachmentId: string,
) =>
  apiBlobRequest(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}/attachments/${encodeURIComponent(attachmentId)}/content`,
  );

const sendEncryptedUploadOnce = (
  url: string,
  file: File,
  token: string | null,
  onProgress?: (percent: number) => void,
): Promise<{ status: number; bodyText: string }> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      resolve({ status: xhr.status, bodyText: xhr.responseText ?? '' });
    };

    xhr.onerror = () => {
      reject(new Error('Không thể kết nối tới máy chủ khi tải tệp vé.'));
    };

    xhr.send(file);
  });

export const uploadEncryptedBookingAttachmentApi = async (
  tripId: string,
  bookingId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<TripBooking> => {
  const url = buildApiUrl(
    `/v1/trips/${encodeURIComponent(tripId)}/bookings/${encodeURIComponent(bookingId)}/attachments/file`,
  );
  let result = await sendEncryptedUploadOnce(
    url,
    file,
    getAccessToken(),
    onProgress,
  );
  if (result.status === 401) {
    const refreshed = await refreshSession();
    if (refreshed?.accessToken) {
      result = await sendEncryptedUploadOnce(
        url,
        file,
        refreshed.accessToken,
        onProgress,
      );
    }
  }

  let parsed: unknown;
  try {
    parsed = result.bodyText ? (JSON.parse(result.bodyText) as unknown) : null;
  } catch {
    parsed = null;
  }

  if (result.status < 200 || result.status >= 300) {
    const fallback: ApiErrorPayload = {
      code: 'UPLOAD_FAILED',
      message: `Tải tệp vé thất bại (${result.status}).`,
    };
    const payload =
      parsed &&
      typeof parsed === 'object' &&
      'code' in parsed &&
      'message' in parsed
        ? (parsed as ApiErrorPayload)
        : fallback;
    throw new ApiClientError(result.status, payload);
  }

  return parsed as TripBooking;
};

export const uploadBookingFileToPresignedUrl = (
  uploadUrl: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', file.type);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Tải tệp lên bộ nhớ thất bại (${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Không thể kết nối tới kho lưu trữ khi tải tệp.'));
    };

    xhr.send(file);
  });
