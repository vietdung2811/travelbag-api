import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as amqp from 'amqplib';
import type { Channel, ChannelModel, ConsumeMessage } from 'amqplib';
import type { MediaConfig } from '../../config/configuration';
import { RETRY_DELAY_MS } from './media.constants';

export type MediaJob = { mediaId: string; ownerId: string };
export type JobOutcome = 'done' | 'retry' | 'failed';

@Injectable()
export class MediaQueue {
  private readonly logger = new Logger(MediaQueue.name);
  private readonly config: MediaConfig;
  private readonly retryQueue: string;

  constructor(config: ConfigService) {
    this.config = config.getOrThrow<MediaConfig>('media');
    this.retryQueue = `${this.config.queue}.retry`;
  }

  async publish(job: MediaJob): Promise<void> {
    const connection = await this.connect();
    try {
      const channel = await connection.createChannel();
      try {
        await channel.assertQueue(this.config.queue, { durable: true });
        channel.sendToQueue(
          this.config.queue,
          Buffer.from(JSON.stringify(job)),
          { persistent: true },
        );
      } finally {
        await channel.close();
      }
    } finally {
      await connection.close();
    }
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

    await channel.consume(
      this.config.queue,
      (message) => {
        if (!message) {
          return;
        }
        void this.handle(channel, message, handler);
      },
      { noAck: false },
    );

    this.logger.log(`Consuming ${this.config.queue}`);
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
    });

    await channel.close();
    await connection.close();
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

  private async connect(): Promise<ChannelModel> {
    return amqp.connect(this.config.rabbitUrl);
  }
}
