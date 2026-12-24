import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqp from 'amqplib';
import type { Channel, ChannelModel, ConfirmChannel } from 'amqplib';
import { randomUUID } from 'node:crypto';
import type { MediaConfig, RealtimeConfig } from '../../config/configuration';
import type {
  RealtimeBroadcastMessage,
  RealtimeEventName,
} from './realtime.types';

type LocalDeliveryHandler = (message: RealtimeBroadcastMessage) => void;

@Injectable()
export class RealtimeEventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeEventsService.name);
  private readonly originId = randomUUID();
  private readonly rabbitUrl: string;
  private readonly exchange: string;
  private readonly enabled: boolean;

  private readonly handlers = new Set<LocalDeliveryHandler>();
  private publishConnection: ChannelModel | null = null;
  private publishChannel: ConfirmChannel | null = null;
  private subscribeConnection: ChannelModel | null = null;
  private subscribeChannel: Channel | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private shuttingDown = false;

  constructor(config: ConfigService) {
    const media = config.getOrThrow<MediaConfig>('media');
    const realtime = config.getOrThrow<RealtimeConfig>('realtime');
    this.rabbitUrl = media.rabbitUrl;
    this.exchange = realtime.exchange;
    this.enabled = realtime.enabled;
  }

  onModuleInit(): void {
    if (!this.enabled) {
      return;
    }
    void this.startSubscriber();
  }

  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    await this.subscribeChannel?.close().catch(() => undefined);
    await this.subscribeConnection?.close().catch(() => undefined);
    await this.publishChannel?.close().catch(() => undefined);
    await this.publishConnection?.close().catch(() => undefined);

    this.subscribeChannel = null;
    this.subscribeConnection = null;
    this.publishChannel = null;
    this.publishConnection = null;
  }

  subscribeLocal(handler: LocalDeliveryHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async emitTripEvent(
    tripId: string,
    event: RealtimeEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.dispatch({
      originId: this.originId,
      scope: 'trip',
      targetId: tripId,
      event,
      payload,
      emittedAt: new Date().toISOString(),
    });
  }

  async emitUserEvent(
    userId: string,
    event: RealtimeEventName,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.dispatch({
      originId: this.originId,
      scope: 'user',
      targetId: userId,
      event,
      payload,
      emittedAt: new Date().toISOString(),
    });
  }

  private async dispatch(message: RealtimeBroadcastMessage): Promise<void> {
    this.deliverLocally(message);
    if (!this.enabled) {
      return;
    }

    try {
      const channel = await this.getPublishChannel();
      channel.publish(this.exchange, '', Buffer.from(JSON.stringify(message)), {
        contentType: 'application/json',
      });
      await channel.waitForConfirms();
    } catch (error) {
      this.logger.warn(
        `Realtime fanout publish skipped: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private deliverLocally(message: RealtimeBroadcastMessage): void {
    for (const handler of this.handlers) {
      handler(message);
    }
  }

  private async getPublishChannel(): Promise<ConfirmChannel> {
    if (this.publishChannel && this.publishConnection) {
      return this.publishChannel;
    }

    const connection = await amqp.connect(this.rabbitUrl);
    connection.on('close', () => {
      if (this.publishConnection === connection) {
        this.publishConnection = null;
        this.publishChannel = null;
      }
    });
    connection.on('error', () => {
      if (this.publishConnection === connection) {
        this.publishConnection = null;
        this.publishChannel = null;
      }
    });

    const channel = await connection.createConfirmChannel();
    await channel.assertExchange(this.exchange, 'fanout', { durable: true });
    this.publishConnection = connection;
    this.publishChannel = channel;
    return channel;
  }

  private async startSubscriber(): Promise<void> {
    if (this.shuttingDown || !this.enabled) {
      return;
    }

    try {
      const connection = await amqp.connect(this.rabbitUrl);
      connection.on('close', () => {
        if (this.subscribeConnection === connection) {
          this.subscribeConnection = null;
          this.subscribeChannel = null;
          this.scheduleReconnect();
        }
      });
      connection.on('error', () => {
        if (this.subscribeConnection === connection) {
          this.subscribeConnection = null;
          this.subscribeChannel = null;
        }
      });

      const channel = await connection.createChannel();
      await channel.assertExchange(this.exchange, 'fanout', { durable: true });
      const { queue } = await channel.assertQueue('', {
        exclusive: true,
        autoDelete: true,
      });
      await channel.bindQueue(queue, this.exchange, '');

      await channel.consume(
        queue,
        (raw) => {
          if (!raw) {
            return;
          }
          try {
            const parsed = JSON.parse(
              raw.content.toString(),
            ) as RealtimeBroadcastMessage;
            if (parsed.originId !== this.originId) {
              this.deliverLocally(parsed);
            }
          } catch {
            this.logger.warn('Ignoring malformed realtime fanout message');
          }
        },
        { noAck: true },
      );

      this.subscribeConnection = connection;
      this.subscribeChannel = channel;
      this.logger.log(`Subscribed to realtime fanout ${this.exchange}`);
    } catch (error) {
      this.logger.warn(
        `Realtime fanout bridge unavailable (${error instanceof Error ? error.message : String(error)}); retrying`,
      );
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.shuttingDown || this.reconnectTimer) {
      return;
    }
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.startSubscriber();
    }, 5_000);
    this.reconnectTimer.unref();
  }
}
