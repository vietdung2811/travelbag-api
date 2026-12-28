import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useToast } from '../../components/toast-store';
import { getAccessToken } from '../../lib/api-client';
import { createRealtimeSocket } from '../../lib/realtime-client';
import type { NotificationKind } from '../../types/api';
import { formatNotificationVi } from './notifications-api';

export type RealtimeNotificationPayload = {
  kind: NotificationKind;
  tripId: string | null;
  postId: string | null;
  title: string | null;
  actorName: string | null;
  message?: string;
};

export const useUserNotificationsRealtime = (enabled: boolean) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    if (!enabled || !getAccessToken()) {
      return;
    }

    const socket = createRealtimeSocket();

    const handleNewNotification = (payload: RealtimeNotificationPayload) => {
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'unread-count'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });

      const message = formatNotificationVi({
        kind: payload.kind,
        actorName: payload.actorName,
        title: payload.title,
        available: true,
        fallbackMessage: payload.message,
      });
      toast.info(message, { title: 'Thông báo mới' });
    };

    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('notification:new', handleNewNotification);
      socket.disconnect();
    };
  }, [enabled, queryClient, toast]);
};
