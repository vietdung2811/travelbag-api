import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useToast } from '../../components/toast-store';
import { getAccessToken } from '../../lib/api-client';
import { createRealtimeSocket } from '../../lib/realtime-client';
import type { NotificationKind } from '../../types/api';
import {
  FRIENDS_QUERY_KEY,
  TRIP_INVITATIONS_QUERY_KEY,
} from '../friends/friends-api';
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
      if (
        payload.kind === 'friend_request' ||
        payload.kind === 'friend_accepted'
      ) {
        void queryClient.invalidateQueries({ queryKey: FRIENDS_QUERY_KEY });
      }
      if (payload.kind === 'trip_invitation') {
        void queryClient.invalidateQueries({
          queryKey: TRIP_INVITATIONS_QUERY_KEY,
        });
      }

      const message = formatNotificationVi({
        kind: payload.kind,
        actorName: payload.actorName,
        title: payload.title,
        available: true,
        fallbackMessage: payload.message,
      });
      toast.info(message, { title: 'Thông báo mới' });
    };

    const handleRetractedNotification = () => {
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'unread-count'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });
    };

    socket.on('notification:new', handleNewNotification);
    socket.on('notification:retracted', handleRetractedNotification);

    return () => {
      socket.off('notification:new', handleNewNotification);
      socket.off('notification:retracted', handleRetractedNotification);
      socket.disconnect();
    };
  }, [enabled, queryClient, toast]);
};
