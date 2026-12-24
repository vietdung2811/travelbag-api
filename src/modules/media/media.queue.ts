import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqp from 'amqplib';
import type {
  Channel,
  ChannelModel,
  ConfirmChannel,
  ConsumeMessage,
} from 'amqplib';
import type { MediaConfig } from '../../config/configuration';
import { RETRY_DELAY_MS } from './media.constants';

export type MediaJob = { mediaId: string; ownerId: string };
export type JobOutcome = 'done' | 'retry' | 'failed';

@Injectable()
export class MediaQueue implements OnModuleDestroy {
  private readonly logger = new Logger(MediaQueue.name);
  private readonly config: MediaConfig;
  private readonly retryQueue: string;
  private publishConnection: ChannelModel | null = null;
  private publishChannel: ConfirmChannel | null = null;
  private queueAsserted = false;

  constructor(config: ConfigService) {
    this.config = config.getOrThrow<MediaConfig>('media');
    this.retryQueue = `${this.config.queue}.retry`;
  }

  async onModuleDestroy(): Promise<void> {
    const channel = this.publishChannel;
    const connection = this.publishConnection;
    this.publishChannel = null;
    this.publishConnection = null;
    this.queueAsserted = false;
    await channel?.close().catch(() => undefined);
    await connection?.close().catch(() => undefined);
  }

  async publish(job: MediaJob): Promise<void> {
    const channel = await this.getPublishChannel();
    if (!this.queueAsserted) {
      await channel.assertQueue(this.config.queue, { durable: true });
      this.queueAsserted = true;
    }
    channel.sendToQueue(this.config.queue, Buffer.from(JSON.stringify(job)), {
      persistent: true,
      contentType: 'application/json',
    });
    await channel.waitForConfirms();
  }

  async consume(
    handler: (job: MediaJob) => Promise<JobOutcome>,
    signal: AbortSignal,
  ): Promise<void> {
    const connection = await this.connect();
    const channel = await connection.createChannel();
    await channel.assertQueue(this.config.queue, { durable: true });
    await channel.assertQueue(this.retryQueue, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': '',
        'x-dead-letter-routing-key': this.config.queue,
        'x-message-ttl': RETRY_DELAY_MS,
      },
    });
    await channel.assertQueue(this.config.deadLetterQueue, { durable: true });
    await channel.prefetch(1);

    const inFlight = new Set<Promise<void>>();

    const { consumerTag } = await channel.consume(
      this.config.queue,
      (message) => {
        if (!message) {
          return;
        }
        const task = this.handle(channel, message, handler).finally(() => {
          inFlight.delete(task);
        });
        inFlight.add(task);
      },
      { noAck: false },
    );

    this.logger.log(`Consuming ${this.config.queue}`);
    await new Promise<void>((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }
      signal.addEventListener('abort', () => resolve(), { once: true });
    });

    await channel.cancel(consumerTag).catch(() => undefined);
    if (inFlight.size > 0) {
      this.logger.log(
        `Draining ${inFlight.size} in-flight media job(s) before shutdown`,
      );
      await Promise.allSettled([...inFlight]);
    }
    await channel.close().catch(() => undefined);
    await connection.close().catch(() => undefined);
  }

  private async handle(
    channel: Channel,
    message: ConsumeMessage,
    handler: (job: MediaJob) => Promise<JobOutcome>,
  ): Promise<void> {
    let job: MediaJob;
    try {
      job = JSON.parse(message.content.toString()) as MediaJob;
    } catch {
      this.logger.warn('Discarding a malformed media job');
      channel.nack(message, false, false);
      return;
    }

    try {
      const outcome = await handler(job);
      if (outcome === 'retry') {
        channel.sendToQueue(this.retryQueue, message.content, {
          persistent: true,
        });
        channel.ack(message);
        return;
      }
      if (outcome === 'failed') {
        channel.sendToQueue(this.config.deadLetterQueue, message.content, {
          persistent: true,
        });
      }
      channel.ack(message);
    } catch (error) {
      this.logger.error(
        `Media job ${job.mediaId} crashed: ${error instanceof Error ? error.message : String(error)}`,
      );
      channel.sendToQueue(this.retryQueue, message.content, {
        persistent: true,
      });
      channel.ack(message);
    }
  }

  private async getPublishChannel(): Promise<ConfirmChannel> {
    if (this.publishChannel && this.publishConnection) {
      return this.publishChannel;
    }

    const connection = await this.connect();
    connection.on('close', () => {
      if (this.publishConnection === connection) {
        this.publishConnection = null;
        this.publishChannel = null;
        this.queueAsserted = false;
      }
    });
    connection.on('error', () => {
      if (this.publishConnection === connection) {
        this.publishConnection = null;
        this.publishChannel = null;
        this.queueAsserted = false;
      }
    });

    const channel = await connection.createConfirmChannel();
    this.publishConnection = connection;
    this.publishChannel = channel;
    return channel;
  }

  private async connect(): Promise<ChannelModel> {
    return amqp.connect(this.config.rabbitUrl);
  }
}
