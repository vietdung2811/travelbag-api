import { Logger } from '@nestjs/common';
import * as amqp from 'amqplib';
import type { ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';

export type DurableQueueOptions = {
  rabbitUrl: string;
  queue: string;
  deadLetterQueue: string;
  retryDelayMs?: number;
  maxAttempts?: number;
  prefetch?: number;
  loggerName: string;
};

export class DurableQueueClient<T> {
  private readonly logger: Logger;
  private readonly retryQueue: string;
  private readonly retryDelayMs: number;
  private readonly maxAttempts: number;
  private readonly prefetch: number;
  private publishConnection: ChannelModel | null = null;
  private publishChannel: ConfirmChannel | null = null;
  private assertedQueues = false;

  constructor(private readonly options: DurableQueueOptions) {
    this.logger = new Logger(options.loggerName);
    this.retryQueue = `${options.queue}.retry`;
    this.retryDelayMs = options.retryDelayMs ?? 10_000;
    this.maxAttempts = options.maxAttempts ?? 3;
    this.prefetch = options.prefetch ?? 5;
  }

  async publish(payload: T): Promise<void> {
    const channel = await this.getPublishChannel();
    if (!this.assertedQueues) {
      await channel.assertQueue(this.options.queue, { durable: true });
      this.assertedQueues = true;
    }

    channel.sendToQueue(
      this.options.queue,
      Buffer.from(JSON.stringify(payload)),
      {
        persistent: true,
        contentType: 'application/json',
        headers: { 'x-attempts': 0 },
      },
    );
    await channel.waitForConfirms();
  }

  async consume(
    handler: (payload: T, attempt: number) => Promise<void>,
    signal: AbortSignal,
  ): Promise<void> {
    const connection = await amqp.connect(this.options.rabbitUrl);
    const channel = await connection.createConfirmChannel();
    await channel.assertQueue(this.options.queue, { durable: true });
    await channel.assertQueue(this.retryQueue, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': '',
        'x-dead-letter-routing-key': this.options.queue,
        'x-message-ttl': this.retryDelayMs,
      },
    });
    await channel.assertQueue(this.options.deadLetterQueue, { durable: true });
    await channel.prefetch(this.prefetch);

    const inFlight = new Set<Promise<void>>();

    const { consumerTag } = await channel.consume(
      this.options.queue,
      (message) => {
        if (!message) {
          return;
        }
        const task = this.handleMessage(channel, message, handler).finally(
          () => {
            inFlight.delete(task);
          },
        );
        inFlight.add(task);
      },
      { noAck: false },
    );

    this.logger.log(`Consuming ${this.options.queue}`);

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
        `Draining ${inFlight.size} in-flight job(s) on ${this.options.queue}`,
      );
      await Promise.allSettled([...inFlight]);
    }
    await channel.close().catch(() => undefined);
    await connection.close().catch(() => undefined);
  }

  async close(): Promise<void> {
    const channel = this.publishChannel;
    const connection = this.publishConnection;
    this.publishChannel = null;
    this.publishConnection = null;
    this.assertedQueues = false;

    await channel?.close().catch(() => undefined);
    await connection?.close().catch(() => undefined);
  }

  private async handleMessage(
    channel: ConfirmChannel,
    message: ConsumeMessage,
    handler: (payload: T, attempt: number) => Promise<void>,
  ): Promise<void> {
    let payload: T;
    try {
      payload = JSON.parse(message.content.toString()) as T;
    } catch {
      this.logger.warn(`Discarding malformed message on ${this.options.queue}`);
      channel.nack(message, false, false);
      return;
    }

    const rawAttempts: unknown = message.properties.headers?.['x-attempts'];
    const attempt =
      typeof rawAttempts === 'number' && Number.isFinite(rawAttempts)
        ? rawAttempts + 1
        : 1;

    try {
      await handler(payload, attempt);
      channel.ack(message);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (attempt >= this.maxAttempts) {
        this.logger.error(
          `Job on ${this.options.queue} moved to DLQ after ${attempt} attempts: ${reason}`,
        );
        channel.sendToQueue(this.options.deadLetterQueue, message.content, {
          persistent: true,
          contentType: 'application/json',
          headers: { 'x-attempts': attempt, 'x-last-error': reason },
        });
        await channel.waitForConfirms();
        channel.ack(message);
        return;
      }

      this.logger.warn(
        `Job on ${this.options.queue} will retry (${attempt}/${this.maxAttempts}): ${reason}`,
      );
      channel.sendToQueue(this.retryQueue, message.content, {
        persistent: true,
        contentType: 'application/json',
        headers: { 'x-attempts': attempt },
      });
      await channel.waitForConfirms();
      channel.ack(message);
    }
  }

  private async getPublishChannel(): Promise<ConfirmChannel> {
    if (this.publishChannel && this.publishConnection) {
      return this.publishChannel;
    }

    const connection = await amqp.connect(this.options.rabbitUrl);
    connection.on('close', () => {
      if (this.publishConnection === connection) {
        this.publishConnection = null;
        this.publishChannel = null;
        this.assertedQueues = false;
      }
    });
    connection.on('error', () => {
      if (this.publishConnection === connection) {
        this.publishConnection = null;
        this.publishChannel = null;
        this.assertedQueues = false;
      }
    });

    const channel = await connection.createConfirmChannel();
    this.publishConnection = connection;
    this.publishChannel = channel;
    return channel;
  }
}
