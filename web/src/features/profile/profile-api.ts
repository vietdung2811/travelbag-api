import { apiRequest } from '../../lib/api-client';
import type {
  ProfileResponse,
  ProfileWriteInput,
  PublicProfileResponse,
} from '../../types/api';
import {
  MAX_PHOTO_BYTES,
  SUPPORTED_PHOTO_TYPES,
  completeMediaUploadApi,
  createMediaUploadApi,
  fetchMediaStatusApi,
  uploadFileToPresignedUrl,
} from '../trips/photos-api';

export const PROFILE_QUERY_KEY = ['profile', 'me'] as const;

export const fetchMyProfileApi = () =>
  apiRequest<ProfileResponse>('/v1/profile');

export const updateMyProfileApi = (input: ProfileWriteInput) =>
  apiRequest<ProfileResponse>('/v1/profile', {
    method: 'PUT',
    body: input,
  });

export const fetchPublicProfileApi = (userId: string) =>
  apiRequest<PublicProfileResponse>(
    `/v1/profiles/${encodeURIComponent(userId)}`,
  );

export type AvatarUploadStage = 'uploading' | 'processing';

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

export const uploadAvatarPhotoApi = async (
  file: File,
  callbacks?: {
    onProgress?: (percent: number) => void;
    onStage?: (stage: AvatarUploadStage) => void;
  },
): Promise<string> => {
  if (
    !SUPPORTED_PHOTO_TYPES.includes(
      file.type as (typeof SUPPORTED_PHOTO_TYPES)[number],
    )
  ) {
    throw new Error('Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.');
  }
  if (file.size < 1 || file.size > MAX_PHOTO_BYTES) {
    throw new Error('Ảnh đại diện phải nhỏ hơn hoặc bằng 10 MB.');
  }

  callbacks?.onStage?.('uploading');
  const session = await createMediaUploadApi(file.type, file.size);
  await uploadFileToPresignedUrl(
    session.putUrl,
    file,
    session.requiredHeaders,
    (percent) => callbacks?.onProgress?.(percent),
  );

  callbacks?.onStage?.('processing');
  let status = await completeMediaUploadApi(session.mediaId, session.uploadId);

  const deadline = Date.now() + 25_000;
  while (status.status === 'pending' || status.status === 'processing') {
    if (Date.now() > deadline) {
      throw new Error(
        'Ảnh đang xử lý lâu hơn dự kiến. Vui lòng thử lại sau ít phút.',
      );
    }
    await wait(700);
    status = await fetchMediaStatusApi(session.mediaId);
  }

  if (status.status !== 'ready') {
    throw new Error(
      'Không thể xử lý ảnh đại diện này. Vui lòng chọn một ảnh khác.',
    );
  }

  return session.mediaId;
};
