import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTripRealtime } from '../features/trips/use-trip-realtime';
import { setAccessToken } from '../lib/api-client';
import {
  MEDIA_READY_EVENT,
  type MediaReadyEventDetail,
} from '../lib/realtime-client';

type EventHandler = (...args: unknown[]) => void;

const listeners = new Map<string, Set<EventHandler>>();
const emitSpy = vi.fn();
const disconnectSpy = vi.fn();

vi.mock('../lib/realtime-client', async () => {
  const actual = await vi.importActual<typeof import('../lib/realtime-client')>(
    '../lib/realtime-client',
  );
  return {
    ...actual,
    createRealtimeSocket: () => ({
      on: (event: string, handler: EventHandler) => {
        const set = listeners.get(event) ?? new Set<EventHandler>();
        set.add(handler);
        listeners.set(event, set);
      },
      off: (event: string, handler: EventHandler) => {
        listeners.get(event)?.delete(handler);
      },
      emit: (...args: unknown[]) => {
        emitSpy(...args);
        const [event, , callback] = args;
        if (event === 'trip:join' && typeof callback === 'function') {
          callback({ ok: true, users: [{ userId: 'u1', name: 'Dũng' }] });
        }
      },
      disconnect: disconnectSpy,
    }),
  };
});

const triggerSocketEvent = (event: string, payload?: unknown) => {
  for (const handler of listeners.get(event) ?? []) {
    handler(payload);
  }
};

const ProbeComponent = ({ tripId }: { tripId: string }) => {
  const { connected, onlineUsers } = useTripRealtime(tripId);
  return (
    <div>
      <span data-testid="status">{connected ? 'online' : 'offline'}</span>
      <span data-testid="users">
        {onlineUsers.map((entry) => entry.name).join(', ')}
      </span>
    </div>
  );
};

describe('useTripRealtime', () => {
  afterEach(() => {
    listeners.clear();
    emitSpy.mockReset();
    disconnectSpy.mockReset();
    setAccessToken(null);
  });

  it('joins trip room on connect, updates presence, invalidates queries, and relays media:ready', () => {
    setAccessToken('token');
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const mediaEvents: MediaReadyEventDetail[] = [];

    const onMediaReady = (event: Event) => {
      mediaEvents.push((event as CustomEvent<MediaReadyEventDetail>).detail);
    };
    window.addEventListener(MEDIA_READY_EVENT, onMediaReady);

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <ProbeComponent tripId="trip-1" />
      </QueryClientProvider>,
    );

    act(() => {
      triggerSocketEvent('connect');
    });

    expect(screen.getByTestId('status')).toHaveTextContent('online');
    expect(screen.getByTestId('users')).toHaveTextContent('Dũng');
    expect(emitSpy).toHaveBeenCalledWith(
      'trip:join',
      { tripId: 'trip-1' },
      expect.any(Function),
    );

    act(() => {
      triggerSocketEvent('presence:updated', {
        tripId: 'trip-1',
        users: [
          { userId: 'u1', name: 'Dũng' },
          { userId: 'u2', name: 'Minh Anh' },
        ],
      });
    });

    expect(screen.getByTestId('users')).toHaveTextContent('Dũng, Minh Anh');

    act(() => {
      triggerSocketEvent('itinerary:updated', { tripId: 'trip-1' });
      triggerSocketEvent('checklist:updated', { tripId: 'trip-1' });
      triggerSocketEvent('expense:updated', { tripId: 'trip-1' });
      triggerSocketEvent('media:ready', {
        mediaId: 'm-1',
        status: 'ready',
        errorCode: null,
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['trips', 'detail', 'trip-1'],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['trips', 'checklist', 'trip-1'],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['trips', 'expenses-summary', 'trip-1'],
    });
    expect(mediaEvents).toEqual([
      { mediaId: 'm-1', status: 'ready', errorCode: null },
    ]);

    unmount();
    expect(emitSpy).toHaveBeenCalledWith('trip:leave', { tripId: 'trip-1' });
    expect(disconnectSpy).toHaveBeenCalled();

    window.removeEventListener(MEDIA_READY_EVENT, onMediaReady);
  });
});
