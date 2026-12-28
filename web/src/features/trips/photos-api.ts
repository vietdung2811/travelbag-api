import { apiRequest } from '../../lib/api-client';
import type {
  MediaUploadSession,
  MediaUploadStatus,
  MemoryReaction,
  MemorySortOption,
  PhotoUrlsResponse,
  TripMemory,
} from '../../types/api';

export const SUPPORTED_PHOTO_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const createMediaUploadApi = (contentType: string, size: number) =>
  apiRequest<MediaUploadSession>('/v1/media/uploads', {
    method: 'POST',
    body: { contentType, size },
  });

export const completeMediaUploadApi = (mediaId: string, uploadId: string) =>
  apiRequest<MediaUploadStatus>(
    `/v1/media/uploads/${encodeURIComponent(mediaId)}/complete`,
    {
      method: 'POST',
      body: { uploadId },
    },
  );

export const fetchMediaStatusApi = (mediaId: string) =>
  apiRequest<MediaUploadStatus>(
    `/v1/media/${encodeURIComponent(mediaId)}/status`,
  );

export const uploadFileToPresignedUrl = (
  putUrl: string,
  file: File,
  requiredHeaders: Record<string, string>,
  onProgress: (percent: number) => void,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', putUrl);
    for (const [key, value] of Object.entries(requiredHeaders)) {
      xhr.setRequestHeader(key, value);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(
          Math.min(100, Math.round((event.loaded / event.total) * 100)),
        );
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
        return;
      }
      reject(
        new Error(`Upload lên kho lưu trữ thất bại (HTTP ${xhr.status}).`),
      );
    };

    xhr.onerror = () => {
      reject(
        new Error(
          'Không thể tải tệp trực tiếp lên kho lưu trữ (kiểm tra mạng hoặc CORS).',
        ),
      );
    };

    xhr.send(file);
  });

export const fetchTripMemoriesApi = (
  tripId: string,
  params?: {
    sort?: MemorySortOption;
    collectionId?: string;
    authorId?: string;
  },
) => {
  const search = new URLSearchParams();
  if (params?.sort && params.sort !== 'newest') {
    search.set('sort', params.sort);
  }
  if (params?.collectionId) {
    search.set('collectionId', params.collectionId);
  }
  if (params?.authorId) {
    search.set('authorId', params.authorId);
  }
  const query = search.toString();
  return apiRequest<TripMemory[]>(
    `/v1/trips/${encodeURIComponent(tripId)}/memories${query ? `?${query}` : ''}`,
  );
};

export const addTripPhotoMemoryApi = (
  tripId: string,
  input: {
    id: string;
    photoId: string;
    stopId?: string | null;
    text?: string | null;
    collectionId?: string | null;
    collectionTitle?: string | null;
  },
) =>
  apiRequest<TripMemory>(`/v1/trips/${encodeURIComponent(tripId)}/memories`, {
    method: 'POST',
    body: {
      id: input.id,
      kind: 'photo',
      photoId: input.photoId,
      ...(input.stopId ? { stopId: input.stopId } : {}),
      ...(input.text?.trim() ? { text: input.text.trim() } : {}),
      ...(input.collectionId ? { collectionId: input.collectionId } : {}),
      ...(input.collectionTitle?.trim()
        ? { collectionTitle: input.collectionTitle.trim() }
        : {}),
    },
  });

export const updateMemoryApi = (
  tripId: string,
  memoryId: string,
  input: {
    text?: string | null;
    collectionId?: string | null;
    collectionTitle?: string | null;
  },
) =>
  apiRequest<TripMemory>(
    `/v1/trips/${encodeURIComponent(tripId)}/memories/${encodeURIComponent(memoryId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );

export const fetchMemoryPhotoUrlsApi = (tripId: string, memoryId: string) =>
  apiRequest<PhotoUrlsResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/memories/${encodeURIComponent(memoryId)}/photo`,
  );

export const reactToMemoryApi = (
  tripId: string,
  memoryId: string,
  emoji: string | null,
) =>
  apiRequest<MemoryReaction[]>(
    `/v1/trips/${encodeURIComponent(tripId)}/memories/${encodeURIComponent(memoryId)}/reaction`,
    {
      method: 'PUT',
      body: { emoji },
    },
  );

export const deleteMemoryApi = (tripId: string, memoryId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/memories/${encodeURIComponent(memoryId)}`,
    {
      method: 'DELETE',
    },
  );
