import { io, type Socket } from 'socket.io-client';
import { getAccessToken } from './api-client';

export type MediaReadyEventDetail = {
  mediaId: string;
  status: 'ready' | 'failed';
  errorCode: string | null;
};

export const MEDIA_READY_EVENT = 'travelbag:media-ready';

const DEFAULT_PRODUCTION_REALTIME_URL =
  'https://travelbag-api-production.up.railway.app';

export const resolveRealtimeOrigin = (): string => {
  const configured = import.meta.env.VITE_REALTIME_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  if (
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.vercel.app')
  ) {
    return DEFAULT_PRODUCTION_REALTIME_URL;
  }
  return typeof window !== 'undefined' ? window.location.origin : '';
};

export const createRealtimeSocket = (): Socket =>
  io(`${resolveRealtimeOrigin()}/realtime`, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 10_000,
    auth: (callback) => {
      callback({ token: getAccessToken() ?? '' });
    },
  });
