import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DurableQueueClient } from '../../common/queues/durable-queue';
import type { MediaConfig, QueuesConfig } from '../../config/configuration';
import type { DispatchNotificationInput } from './notifications.service';

@Injectable()
export class NotificationsQueue implements OnModuleDestroy {
  private readonly client: DurableQueueClient<DispatchNotificationInput>;
  readonly enabled: boolean;

  constructor(config: ConfigService) {
    const media = config.getOrThrow<MediaConfig>('media');
    const queues = config.getOrThrow<QueuesConfig>('queues');
    this.enabled = queues.durableAsyncEnabled;
    this.client = new DurableQueueClient<DispatchNotificationInput>({
      rabbitUrl: media.rabbitUrl,
      queue: queues.notificationsQueue,
      deadLetterQueue: queues.notificationsDlq,
      retryDelayMs: 5_000,
      maxAttempts: 3,
      prefetch: 10,
      loggerName: NotificationsQueue.name,
    });
  }

  publish(job: DispatchNotificationInput): Promise<void> {
    return this.client.publish(job);
  }

  consume(
    handler: (job: DispatchNotificationInput) => Promise<void>,
    signal: AbortSignal,
  ): Promise<void> {
    return this.client.consume((job) => handler(job), signal);
  }

  onModuleDestroy(): Promise<void> {
    return this.client.close();
  }
}
