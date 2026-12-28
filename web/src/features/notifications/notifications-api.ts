import { apiRequest } from '../../lib/api-client';
import type {
  NotificationItem,
  NotificationKind,
  NotificationsPage,
  UnreadNotificationsResponse,
} from '../../types/api';

export const fetchNotificationsApi = (cursor?: string) => {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiRequest<NotificationsPage>(`/v1/notifications${query}`);
};

export const fetchUnreadNotificationsCountApi = () =>
  apiRequest<UnreadNotificationsResponse>('/v1/notifications/unread-count');

export const markNotificationReadApi = (id: string) =>
  apiRequest<{ id: string; isRead: boolean }>(
    `/v1/notifications/${encodeURIComponent(id)}/read`,
    { method: 'PUT' },
  );

export const markAllNotificationsReadApi = () =>
  apiRequest<{ updatedCount: number; unreadCount: number }>(
    '/v1/notifications/read-all',
    { method: 'PUT' },
  );

export const formatNotificationVi = (params: {
  kind: NotificationKind;
  actorName: string | null;
  title: string | null;
  available?: boolean;
  fallbackMessage?: string;
}): string => {
  if (params.available === false) {
    return 'Hoạt động này không còn tồn tại.';
  }
  const actor = params.actorName || 'Thành viên';
  const suffix = params.title ? ` "${params.title}"` : '';

  switch (params.kind) {
    case 'friend_request':
      return `${actor} đã gửi cho bạn lời mời kết bạn`;
    case 'friend_accepted':
      return `${actor} đã chấp nhận lời mời kết bạn`;
    case 'trip_invitation':
      return `${actor} đã mời bạn tham gia chuyến đi${suffix}`;
    case 'memory_reaction':
      return `${actor} đã thả cảm xúc vào ảnh của bạn trong${suffix || ' chuyến đi'}`;
    case 'friend_checkin':
      return `${actor} vừa check-in trong${suffix || ' chuyến đi'}`;
    case 'post_like':
      return `${actor} đã thích bài viết${suffix}`;
    case 'post_comment':
      return `${actor} đã bình luận vào bài viết${suffix}`;
    case 'post_save':
      return `${actor} đã lưu lịch trình${suffix}`;
    case 'itinerary_copy':
      return `${actor} đã sao chép lịch trình${suffix}`;
    case 'checklist_assigned':
      return `${actor} đã giao cho bạn một mục chuẩn bị${suffix}`;
    case 'itinerary_day_finalized':
      return `${actor} đã chốt lịch trình${suffix}`;
    case 'trip_expense_added':
      return `${actor} đã thêm khoản chi mới${suffix}`;
    case 'trip_photo_added':
      return `${actor} đã tải ảnh mới lên${suffix || ' album chuyến đi'}`;
    case 'change_request_created':
      return `${actor} đã gửi đề xuất chỉnh sửa lịch trình${suffix}`;
    case 'change_request_approved':
      return `${actor} đã duyệt đề xuất chỉnh sửa của bạn trong${suffix || ' chuyến đi'}`;
    case 'change_request_rejected':
      return `${actor} đã từ chối đề xuất chỉnh sửa của bạn trong${suffix || ' chuyến đi'}`;
    default:
      return params.fallbackMessage ?? 'Bạn có thông báo mới.';
  }
};

export const formatNotificationItemMessage = (item: NotificationItem): string =>
  formatNotificationVi({
    kind: item.kind,
    actorName: item.actorName,
    title: item.title,
    available: item.available,
    fallbackMessage: item.message,
  });
