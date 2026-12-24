import { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import type { TripsRepository } from '../trips/trips.repository';
import type { UserDocument } from '../users/user.schema';
import type { UsersRepository } from '../users/users.repository';
import { PresenceTracker } from './presence.tracker';
import { RealtimeEventsService } from './realtime.events';
import { RealtimeGateway } from './realtime.gateway';

describe('PresenceTracker and RealtimeGateway', () => {
  it('deduplicates multiple tabs per user and cleans up presence on disconnect', () => {
    const tracker = new PresenceTracker();

    const first = tracker.join('trip-1', 'sock-1', {
      userId: 'u1',
      name: 'Dũng',
    });
    expect(first).toEqual([{ userId: 'u1', name: 'Dũng' }]);

    const secondTab = tracker.join('trip-1', 'sock-2', {
      userId: 'u1',
      name: 'Dũng',
    });
    expect(secondTab).toEqual([{ userId: 'u1', name: 'Dũng' }]);

    const withFriend = tracker.join('trip-1', 'sock-3', {
      userId: 'u2',
      name: 'An',
    });
    expect(withFriend).toEqual([
      { userId: 'u2', name: 'An' },
      { userId: 'u1', name: 'Dũng' },
    ]);

    const afterOneTabClosed = tracker.disconnect('sock-1');
    expect(afterOneTabClosed).toEqual([
      {
        tripId: 'trip-1',
        users: [
          { userId: 'u2', name: 'An' },
          { userId: 'u1', name: 'Dũng' },
        ],
      },
    ]);

    const afterLastTabClosed = tracker.disconnect('sock-2');
    expect(afterLastTabClosed).toEqual([
      {
        tripId: 'trip-1',
        users: [{ userId: 'u2', name: 'An' }],
      },
    ]);
  });

  it('verifies JWT on connect, enforces trip membership on trip:join, and forwards fanout events', async () => {
    const config = {
      getOrThrow: (key: string) => {
        if (key === 'jwt') {
          return {
            signingKey: 'a-very-long-signing-key-with-at-least-32-chars',
            issuer: 'travelbag-api',
            audience: 'travelbag-app',
            accessTokenMinutes: 15,
            refreshTokenDays: 7,
          };
        }
        if (key === 'media') {
          return { rabbitUrl: 'amqp://localhost:5672' };
        }
        return { exchange: 'travelbag.realtime', enabled: false };
      },
    } as unknown as ConfigService;

    const jwt = {
      verifyAsync: jest.fn().mockResolvedValue({ sub: 'u1' }),
    } as unknown as jest.Mocked<JwtService>;

    const trips = {
      findVisible: jest.fn(),
    } as unknown as jest.Mocked<TripsRepository>;

    const userDoc = {
      _id: { toString: () => 'u1' },
      email: 'owner@travelbag.app',
      displayName: 'Dũng',
    } as unknown as UserDocument;

    const users = {
      findById: jest.fn().mockResolvedValue(userDoc),
    } as unknown as jest.Mocked<UsersRepository>;

    const events = new RealtimeEventsService(config);
    const gateway = new RealtimeGateway(config, jwt, trips, users, events);

    const emitted: Array<{ room: string; event: string; payload: unknown }> =
      [];
    gateway.server = {
      to: (room: string) => ({
        emit: (event: string, payload: unknown) => {
          emitted.push({ room, event, payload });
        },
      }),
    } as unknown as Server;

    gateway.onModuleInit();

    const joinedRooms: string[] = [];
    const disconnect = jest.fn();
    const socket = {
      id: 'sock-1',
      data: {},
      handshake: { auth: { token: 'valid-jwt' }, headers: {} },
      join: jest.fn((room: string) => {
        joinedRooms.push(room);
        return Promise.resolve();
      }),
      leave: jest.fn().mockResolvedValue(undefined),
      disconnect,
    } as unknown as Socket;

    await gateway.handleConnection(socket);
    expect(disconnect).not.toHaveBeenCalled();
    expect(joinedRooms).toContain('user:u1');

    trips.findVisible.mockResolvedValueOnce(null);
    const denied = await gateway.handleTripJoin(socket, { tripId: 'secret' });
    expect(denied).toEqual({ ok: false, code: 'TRIP_NOT_FOUND' });

    trips.findVisible.mockResolvedValueOnce({ id: 'trip-1' } as never);
    const allowed = await gateway.handleTripJoin(socket, { tripId: 'trip-1' });
    expect(allowed).toEqual({
      ok: true,
      tripId: 'trip-1',
      users: [{ userId: 'u1', name: 'Dũng' }],
    });

    await events.emitTripEvent('trip-1', 'checklist:updated', {
      tripId: 'trip-1',
      itemId: 'chk_1',
    });

    const checklistEvent = emitted.find(
      (entry) => entry.event === 'checklist:updated',
    );
    expect(checklistEvent?.room).toBe('trip:trip-1');
    expect(checklistEvent?.payload).toMatchObject({
      tripId: 'trip-1',
      itemId: 'chk_1',
    });

    await events.emitUserEvent('u1', 'media:ready', {
      mediaId: 'm1',
      status: 'ready',
    });

    const mediaEvent = emitted.find((entry) => entry.event === 'media:ready');
    expect(mediaEvent?.room).toBe('user:u1');
    expect(mediaEvent?.payload).toMatchObject({
      mediaId: 'm1',
      status: 'ready',
    });

    gateway.onModuleDestroy();
  });
});
