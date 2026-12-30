import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { getAccessToken } from '../../lib/api-client';
import {
  MEDIA_READY_EVENT,
  createRealtimeSocket,
  type MediaReadyEventDetail,
} from '../../lib/realtime-client';

export type OnlineTripUser = {
  userId: string;
  name: string;
};

type PresencePayload = {
  tripId: string;
  users: OnlineTripUser[];
};

export const useTripRealtime = (tripId: string | undefined) => {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<OnlineTripUser[]>([]);

  useEffect(() => {
    if (!tripId || !getAccessToken()) {
      return;
    }

    const socket = createRealtimeSocket();

    const joinRoom = () => {
      setConnected(true);
      socket.emit(
        'trip:join',
        { tripId },
        (response?: { ok?: boolean; users?: OnlineTripUser[] }) => {
          if (response?.ok && Array.isArray(response.users)) {
            setOnlineUsers(response.users);
          }
        },
      );
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handlePresence = (payload: PresencePayload) => {
      if (payload.tripId === tripId && Array.isArray(payload.users)) {
        setOnlineUsers(payload.users);
      }
    };

    const handleTripUpdated = () => {
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'detail', tripId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'members', tripId],
      });
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
    };

    const handleItineraryUpdated = () => {
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'detail', tripId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'day-history', tripId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'day-proposals', tripId],
      });
    };

    const handleChecklistUpdated = () => {
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'checklist', tripId],
      });
    };

    const handleExpenseUpdated = () => {
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'expenses', tripId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'expenses-summary', tripId],
      });
    };

    const handleBookingUpdated = () => {
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'bookings', tripId],
      });
    };

    const handleMemoryUpdated = () => {
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'memories', tripId],
      });
    };

    const handleMediaReady = (payload: MediaReadyEventDetail) => {
      window.dispatchEvent(
        new CustomEvent<MediaReadyEventDetail>(MEDIA_READY_EVENT, {
          detail: payload,
        }),
      );
    };

    socket.on('connect', joinRoom);
    socket.on('disconnect', handleDisconnect);
    socket.on('presence:updated', handlePresence);
    socket.on('trip:updated', handleTripUpdated);
    socket.on('itinerary:updated', handleItineraryUpdated);
    socket.on('checklist:updated', handleChecklistUpdated);
    socket.on('expense:updated', handleExpenseUpdated);
    socket.on('booking:updated', handleBookingUpdated);
    socket.on('memory:updated', handleMemoryUpdated);
    socket.on('media:ready', handleMediaReady);

    return () => {
      socket.emit('trip:leave', { tripId });
      socket.off('connect', joinRoom);
      socket.off('disconnect', handleDisconnect);
      socket.off('presence:updated', handlePresence);
      socket.off('trip:updated', handleTripUpdated);
      socket.off('itinerary:updated', handleItineraryUpdated);
      socket.off('checklist:updated', handleChecklistUpdated);
      socket.off('expense:updated', handleExpenseUpdated);
      socket.off('booking:updated', handleBookingUpdated);
      socket.off('memory:updated', handleMemoryUpdated);
      socket.off('media:ready', handleMediaReady);
      socket.disconnect();
      setConnected(false);
      setOnlineUsers([]);
    };
  }, [queryClient, tripId]);

  return { connected, onlineUsers };
};
