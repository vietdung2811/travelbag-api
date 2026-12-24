import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { JwtConfig } from '../../config/configuration';
import { TripsRepository } from '../trips/trips.repository';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { PresenceTracker } from './presence.tracker';
import { RealtimeEventsService } from './realtime.events';
import type { PresenceUser, RealtimeBroadcastMessage } from './realtime.types';

type AuthenticatedSocketData = {
  user?: PresenceUser;
};

type AccessTokenClaims = {
  sub?: string;
};

type JoinTripPayload = {
  tripId?: string;
};

@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: true, credentials: true },
})
export class RealtimeGateway
  implements
    OnGatewayConnection,
    OnGatewayDisconnect,
    OnModuleInit,
    OnModuleDestroy
{
  @WebSocketServer()
  server?: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly jwtConfig: JwtConfig;
  private readonly presence = new PresenceTracker();
  private unsubscribeLocal: (() => void) | null = null;

  constructor(
    config: ConfigService,
    private readonly jwt: JwtService,
    private readonly trips: TripsRepository,
    private readonly users: UsersRepository,
    private readonly events: RealtimeEventsService,
  ) {
    this.jwtConfig = config.getOrThrow<JwtConfig>('jwt');
  }

  onModuleInit(): void {
    this.unsubscribeLocal = this.events.subscribeLocal((message) => {
      this.forwardToClients(message);
    });
  }

  onModuleDestroy(): void {
    this.unsubscribeLocal?.();
    this.unsubscribeLocal = null;
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = this.extractToken(client);
    if (!token) {
      client.disconnect(true);
      return;
    }

    try {
      const claims = await this.jwt.verifyAsync<AccessTokenClaims>(token, {
        secret: this.jwtConfig.signingKey,
        issuer: this.jwtConfig.issuer,
        audience: this.jwtConfig.audience,
      });

      if (!claims.sub) {
        client.disconnect(true);
        return;
      }

      const account = await this.users.findById(claims.sub);
      if (!account) {
        client.disconnect(true);
        return;
      }

      const user: PresenceUser = {
        userId: account._id.toString(),
        name: displayNameOf(account),
      };

      (client.data as AuthenticatedSocketData).user = user;
      await client.join(this.userRoom(user.userId));
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const affected = this.presence.disconnect(client.id);
    for (const entry of affected) {
      this.server?.to(this.tripRoom(entry.tripId)).emit('presence:updated', {
        tripId: entry.tripId,
        users: entry.users,
      });
    }
  }

  @SubscribeMessage('trip:join')
  async handleTripJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: JoinTripPayload,
  ): Promise<{
    ok: boolean;
    tripId?: string;
    users?: PresenceUser[];
    code?: string;
  }> {
    const user = (client.data as AuthenticatedSocketData).user;
    const tripId = typeof body?.tripId === 'string' ? body.tripId.trim() : '';

    if (!user || !tripId) {
      return { ok: false, code: 'UNAUTHORIZED' };
    }

    const trip = await this.trips.findVisible(user.userId, tripId);
    if (!trip) {
      return { ok: false, code: 'TRIP_NOT_FOUND' };
    }

    const room = this.tripRoom(tripId);
    await client.join(room);
    const users = this.presence.join(tripId, client.id, user);
    this.server?.to(room).emit('presence:updated', { tripId, users });

    return { ok: true, tripId, users };
  }

  @SubscribeMessage('trip:leave')
  async handleTripLeave(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: JoinTripPayload,
  ): Promise<{ ok: boolean }> {
    const tripId = typeof body?.tripId === 'string' ? body.tripId.trim() : '';
    if (!tripId) {
      return { ok: false };
    }

    const room = this.tripRoom(tripId);
    await client.leave(room);
    const users = this.presence.leave(tripId, client.id);
    this.server?.to(room).emit('presence:updated', { tripId, users });
    return { ok: true };
  }

  private forwardToClients(message: RealtimeBroadcastMessage): void {
    if (!this.server) {
      return;
    }

    const room =
      message.scope === 'trip'
        ? this.tripRoom(message.targetId)
        : this.userRoom(message.targetId);

    this.server.to(room).emit(message.event, {
      ...message.payload,
      emittedAt: message.emittedAt,
    });
  }

  private extractToken(client: Socket): string | null {
    const authToken: unknown = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim().length > 0) {
      return authToken.trim();
    }

    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      const value = header.slice('Bearer '.length).trim();
      return value.length > 0 ? value : null;
    }

    this.logger.debug(`Socket ${client.id} rejected: missing JWT`);
    return null;
  }

  private tripRoom(tripId: string): string {
    return `trip:${tripId}`;
  }

  private userRoom(userId: string): string {
    return `user:${userId}`;
  }
}
