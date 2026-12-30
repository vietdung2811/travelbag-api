import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Camera,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AppShell } from '../../components/app-shell';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import type { ProfileResponse } from '../../types/api';
import { useAuth } from '../auth/auth-store';
import {
  PROFILE_QUERY_KEY,
  fetchMyProfileApi,
  updateMyProfileApi,
  uploadAvatarPhotoApi,
  type AvatarUploadStage,
} from './profile-api';
import { UserAvatar } from './user-avatar';

const MAX_NAME_LEN = 60;
const MAX_BIO_LEN = 300;

const profileErrorMessage = (error: unknown): string => {
  if (error instanceof ApiClientError) {
    switch (error.code) {
      case 'INVALID_DISPLAY_NAME':
        return 'Tên hiển thị cần dài từ 1 đến 60 ký tự hợp lệ.';
      case 'INVALID_BIRTHDAY':
        return 'Ngày sinh không hợp lệ (chọn ngày từ năm 1900 đến hôm nay).';
      case 'PROFILE_CONFLICT':
        return 'Hồ sơ vừa được thay đổi ở thiết bị khác. Hãy tải lại dữ liệu mới nhất trước khi lưu.';
      case 'MEDIA_DISABLED':
        return 'Tính năng tải ảnh hiện chưa được bật trên máy chủ.';
      default:
        return error.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Không thể cập nhật hồ sơ lúc này. Vui lòng thử lại.';
};

const todayIsoDate = (): string => new Date().toISOString().slice(0, 10);

const ProfileEditorForm = ({
  profile,
  userId,
}: {
  profile: ProfileResponse;
  userId: string;
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [birthday, setBirthday] = useState(profile.birthday ?? '');
  const [error, setError] = useState<string | null>(null);
  const [isConflict, setIsConflict] = useState(false);

  const [uploadStage, setUploadStage] = useState<AvatarUploadStage | null>(
    null,
  );
  const [uploadProgress, setUploadProgress] = useState(0);

  const syncProfileCaches = (updated: ProfileResponse) => {
    queryClient.setQueryData([...PROFILE_QUERY_KEY, userId], updated);
    void queryClient.invalidateQueries({ queryKey: ['friends'] });
    void queryClient.invalidateQueries({ queryKey: ['trips', 'members'] });
  };

  const saveMutation = useMutation({
    mutationFn: (overrides?: { avatarPhotoId?: string | null }) =>
      updateMyProfileApi({
        displayName: displayName.trim(),
        bio: bio.trim() ? bio.trim() : null,
        hometown: profile.hometownPlaceId ? null : profile.hometown,
        birthday: birthday.trim() ? birthday.trim() : null,
        avatarPhotoId:
          overrides && 'avatarPhotoId' in overrides
            ? overrides.avatarPhotoId
            : profile.avatarPhotoId,
        expectedVersion: profile.version,
      }),
    onSuccess: (updated, overrides) => {
      setError(null);
      setIsConflict(false);
      syncProfileCaches(updated);
      if (overrides && 'avatarPhotoId' in overrides) {
        toast.success(
          overrides.avatarPhotoId
            ? 'Đã cập nhật ảnh đại diện.'
            : 'Đã gỡ ảnh đại diện.',
        );
      } else {
        toast.success('Đã lưu thông tin hồ sơ.');
      }
    },
    onError: (err) => {
      setError(profileErrorMessage(err));
      setIsConflict(
        err instanceof ApiClientError && err.code === 'PROFILE_CONFLICT',
      );
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsConflict(false);

    const trimmedName = displayName.trim();
    if (!trimmedName || trimmedName.length > MAX_NAME_LEN) {
      setError('Tên hiển thị cần dài từ 1 đến 60 ký tự.');
      return;
    }
    if (bio.trim().length > MAX_BIO_LEN) {
      setError('Giới thiệu ngắn tối đa 300 ký tự.');
      return;
    }
    if (birthday && (birthday < '1900-01-01' || birthday > todayIsoDate())) {
      setError('Ngày sinh cần nằm trong khoảng từ năm 1900 đến hôm nay.');
      return;
    }

    saveMutation.mutate(undefined);
  };

  const handleAvatarSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    setError(null);
    setIsConflict(false);
    setUploadProgress(0);
    setUploadStage('uploading');

    try {
      const mediaId = await uploadAvatarPhotoApi(file, {
        onProgress: setUploadProgress,
        onStage: setUploadStage,
      });
      await saveMutation.mutateAsync({ avatarPhotoId: mediaId });
    } catch (err) {
      setError(profileErrorMessage(err));
    } finally {
      setUploadStage(null);
      setUploadProgress(0);
    }
  };

  const handleRemoveAvatar = () => {
    if (!profile.avatarPhotoId || saveMutation.isPending || uploadStage) {
      return;
    }
    setError(null);
    setIsConflict(false);
    saveMutation.mutate({ avatarPhotoId: null });
  };

  const handleReloadProfile = () => {
    setError(null);
    setIsConflict(false);
    void queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY });
  };

  const isUploading = uploadStage !== null;
  const isDirty =
    displayName.trim() !== profile.displayName ||
    (bio.trim() || null) !== (profile.bio ?? null) ||
    (birthday.trim() || null) !== (profile.birthday ?? null);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)]">
      <section className="tb-card rounded-2xl p-6">
        <h2 className="text-base leading-[1.3] font-semibold text-ink">
          Ảnh đại diện
        </h2>
        <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
          Hiển thị cùng tên của bạn trong danh sách bạn bè, thông báo và các
          chuyến đi chung.
        </p>

        <div className="mt-6 flex flex-col items-center gap-4 text-center">
          <UserAvatar
            name={displayName.trim() || profile.displayName}
            avatarUrl={profile.avatarUrl}
            size="xl"
          />

          <div className="min-w-0 max-w-full">
            <p className="truncate text-base font-semibold text-ink">
              {displayName.trim() || profile.displayName}
            </p>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {profile.email}
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => void handleAvatarSelected(event)}
            aria-label="Chọn ảnh đại diện"
            className="sr-only"
          />

          {isUploading ? (
            <div className="w-full max-w-xs space-y-2">
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-accent">
                <Loader2
                  className="size-3.5 shrink-0 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>
                  {uploadStage === 'uploading'
                    ? `Đang tải ảnh lên (${uploadProgress}%)…`
                    : 'Đang xử lý ảnh đại diện…'}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-200"
                  style={{
                    width: `${uploadStage === 'processing' ? 100 : uploadProgress}%`,
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent py-2 ps-3 pe-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                <Camera
                  className="size-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {profile.avatarUrl ? 'Đổi ảnh đại diện' : 'Tải ảnh đại diện'}
                </span>
              </button>

              {profile.avatarPhotoId ? (
                <button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={handleRemoveAvatar}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-black/12 bg-surface py-2 ps-2.5 pe-3 text-xs font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-60"
                >
                  <Trash2
                    className="size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>Gỡ ảnh</span>
                </button>
              ) : null}
            </div>
          )}

          <p className="text-[11px] text-ink-muted">
            Hỗ trợ JPEG, PNG, WebP tối đa 10 MB.
          </p>
        </div>
      </section>

      <section className="tb-card rounded-2xl p-6">
        <div className="border-b border-black/6 pb-3.5">
          <h2 className="text-base leading-[1.3] font-semibold text-ink">
            Thông tin cá nhân
          </h2>
          <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
            Cập nhật tên hiển thị, giới thiệu ngắn và ngày sinh của tài khoản.
          </p>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-start justify-between gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-xs leading-normal text-pretty text-danger"
          >
            <div className="flex min-w-0 items-start gap-2">
              <AlertCircle
                className="mt-0.5 size-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
            {isConflict ? (
              <button
                type="button"
                onClick={handleReloadProfile}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-danger/30 bg-surface px-2.5 py-1 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
              >
                <RefreshCw
                  className="size-3 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Tải lại mới nhất</span>
              </button>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="profile-display-name"
                className="text-xs font-medium text-ink"
              >
                Tên hiển thị <span className="text-danger">*</span>
              </label>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {displayName.trim().length}/{MAX_NAME_LEN}
              </span>
            </div>
            <input
              id="profile-display-name"
              type="text"
              required
              maxLength={MAX_NAME_LEN}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Ví dụ: Minh Nguyễn"
              className="mt-1.5 w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="profile-email"
              className="block text-xs font-medium text-ink"
            >
              Email tài khoản
            </label>
            <input
              id="profile-email"
              type="email"
              readOnly
              disabled
              value={profile.email}
              className="mt-1.5 w-full rounded-lg border border-black/10 bg-subtle/70 px-3 py-2 text-base text-ink-secondary sm:text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="profile-bio"
                className="text-xs font-medium text-ink"
              >
                Giới thiệu ngắn
              </label>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {bio.trim().length}/{MAX_BIO_LEN}
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={MAX_BIO_LEN}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
              placeholder="Sở thích du lịch, phong cách đi chơi hoặc vài dòng giới thiệu…"
              className="mt-1.5 w-full resize-none rounded-lg border border-black/15 bg-surface px-3 py-2 text-base leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="profile-birthday"
              className="block text-xs font-medium text-ink"
            >
              Ngày sinh
            </label>
            <input
              id="profile-birthday"
              type="date"
              min="1900-01-01"
              max={todayIsoDate()}
              value={birthday}
              onChange={(event) => setBirthday(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:max-w-xs sm:text-sm"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-black/6 pt-4">
            <button
              type="submit"
              disabled={saveMutation.isPending || isUploading || !isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent py-2 ps-3.5 pe-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
            >
              {saveMutation.isPending ? (
                <Loader2
                  className="size-4 shrink-0 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : (
                <Save
                  className="size-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              <span>
                {saveMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

export const ProfilePage = () => {
  const { user } = useAuth();
  const userId = user?.id ?? 'anonymous';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: [...PROFILE_QUERY_KEY, userId],
    queryFn: fetchMyProfileApi,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] leading-[1.15] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[2rem]">
            Hồ sơ cá nhân
          </h1>
          <p className="mt-1.5 max-w-[65ch] text-sm leading-normal text-pretty text-ink-secondary">
            Quản lý tên hiển thị, ảnh đại diện và thông tin cơ bản của bạn trên
            TravelBag
          </p>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)]">
            <div className="tb-card h-72 rounded-2xl p-6" />
            <div className="tb-card h-96 rounded-2xl p-6" />
          </div>
        ) : isError || !data ? (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-danger/20 bg-danger-soft p-6 text-sm text-danger">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle
                className="size-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Không tải được thông tin hồ sơ.</span>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-lg border border-danger/25 bg-surface px-3.5 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
            >
              Thử tải lại
            </button>
          </div>
        ) : (
          <ProfileEditorForm
            key={`${userId}-${data.version}-${data.avatarPhotoId ?? 'none'}`}
            profile={data}
            userId={userId}
          />
        )}
      </div>
    </AppShell>
  );
};
