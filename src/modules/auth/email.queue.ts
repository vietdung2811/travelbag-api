import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DurableQueueClient } from '../../common/queues/durable-queue';
import type { MediaConfig, QueuesConfig } from '../../config/configuration';

export type PasswordResetEmailJob = {
  kind: 'password_reset';
  toEmail: string;
  resetUrl: string;
  expiresInMinutes: number;
};

@Injectable()
export class EmailQueue implements OnModuleDestroy {
  private readonly client: DurableQueueClient<PasswordResetEmailJob>;
  readonly enabled: boolean;

  constructor(config: ConfigService) {
    const media = config.getOrThrow<MediaConfig>('media');
    const queues = config.getOrThrow<QueuesConfig>('queues');
    this.enabled = queues.durableAsyncEnabled;
    this.client = new DurableQueueClient<PasswordResetEmailJob>({
      rabbitUrl: media.rabbitUrl,
      queue: queues.emailQueue,
      deadLetterQueue: queues.emailDlq,
      retryDelayMs: 10_000,
      maxAttempts: 3,
      prefetch: 5,
      loggerName: EmailQueue.name,
    });
  }

  publish(job: PasswordResetEmailJob): Promise<void> {
    return this.client.publish(job);
  }

  consume(
    handler: (job: PasswordResetEmailJob) => Promise<void>,
    signal: AbortSignal,
  ): Promise<void> {
    return this.client.consume((job) => handler(job), signal);
  }

  onModuleDestroy(): Promise<void> {
    return this.client.close();
  }
}
