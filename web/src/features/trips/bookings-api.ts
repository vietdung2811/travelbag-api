import { apiRequest } from '../../lib/api-client';
import type {
  BookingAttachmentUploadResponse,
  BookingAttachmentUrlResponse,
  BookingStatus,
  BookingType,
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
