import {
  BeforeApplicationShutdown,
  Injectable,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import * as amqp from 'amqplib';
import type { Connection } from 'mongoose';
import type {
  MediaConfig,
  ObservabilityConfig,
  QueuesConfig,
} from '../../config/configuration';
import { BehaviorEventsPublisher } from '../social/behavior-events.publisher';
import { MetricsService } from './metrics.service';

export type HealthCheckResult = {
  healthy: boolean;
  body: {
    status: 'ok' | 'degraded';
    uptime: number;
    checks: { mongodb: 'up' | 'down' };
  };
};

export type ReadinessCheckResult = {
  ready: boolean;
  body: {
    status: 'ready' | 'draining' | 'not_ready';
    version: string;
    uptime: number;
    checks: {
      mongodb: 'up' | 'down';
      rabbitmq: 'up' | 'down' | 'skipped';
    };
  };
};

export type KafkaCheckResult = {
  healthy: boolean;
  body: {
    status: 'ok' | 'degraded' | 'disabled';
    kafka: 'up' | 'down' | 'disabled';
    error?: string;
  };
};

@Injectable()
export class HealthService implements BeforeApplicationShutdown {
  private draining = false;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly kafka: BehaviorEventsPublisher,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly metrics?: MetricsService,
  ) {}

  beforeApplicationShutdown(): void {
    this.draining = true;
  }

  async check(): Promise<HealthCheckResult> {
    const mongodbUp = await this.pingMongo();
    return {
      healthy: mongodbUp,
      body: {
        status: mongodbUp ? 'ok' : 'degraded',
        uptime: Math.round(process.uptime()),
        checks: { mongodb: mongodbUp ? 'up' : 'down' },
      },
    };
  }

  async checkReadiness(): Promise<ReadinessCheckResult> {
    const obs = this.config?.get<ObservabilityConfig>('observability');
    const version = obs?.appVersion ?? '1.0.0';

    if (this.draining) {
      return {
        ready: false,
        body: {
          status: 'draining',
          version,
          uptime: Math.round(process.uptime()),
          checks: { mongodb: 'up', rabbitmq: 'skipped' },
        },
      };
    }

    const mongodbUp = await this.pingMongo();
    const rabbitmq = await this.probeRabbitMq();
    const ready = mongodbUp && rabbitmq !== 'down';

    return {
      ready,
      body: {
        status: ready ? 'ready' : 'not_ready',
        version,
        uptime: Math.round(process.uptime()),
        checks: {
          mongodb: mongodbUp ? 'up' : 'down',
          rabbitmq,
        },
      },
    };
  }

  async refreshDlqMetrics(): Promise<void> {
    if (!this.metrics || !this.config || process.env.NODE_ENV === 'test') {
      return;
    }

    const media = this.config.get<MediaConfig>('media');
    const queues = this.config.get<QueuesConfig>('queues');
    if (!media?.rabbitUrl) {
      return;
    }

    const targets: Array<{ label: string; name: string }> = [
      { label: 'media', name: media.deadLetterQueue },
      ...(queues
        ? [
            { label: 'notifications', name: queues.notificationsDlq },
            { label: 'emails', name: queues.emailDlq },
          ]
        : []),
    ];

    try {
      const connection = await amqp.connect(media.rabbitUrl, { timeout: 1000 });
      try {
        for (const target of targets) {
          const channel = await connection.createChannel();
          try {
            const info = await channel.checkQueue(target.name);
            this.metrics.setQueueDlqDepth(target.label, info.messageCount);
          } catch {
            this.metrics.setQueueDlqDepth(target.label, 0);
          } finally {
            await channel.close().catch(() => undefined);
          }
        }
      } finally {
        await connection.close().catch(() => undefined);
      }
    } catch {
      return;
    }
  }

  async checkKafka(): Promise<KafkaCheckResult> {
    const result = await this.kafka.checkHealth();
    if (!result.enabled) {
      return {
        healthy: true,
        body: { status: 'disabled', kafka: 'disabled' },
      };
    }

    if (result.healthy) {
      return {
        healthy: true,
        body: { status: 'ok', kafka: 'up' },
      };
    }

    return {
      healthy: false,
      body: {
        status: 'degraded',
        kafka: 'down',
        error: result.error,
      },
    };
  }

  private async pingMongo(): Promise<boolean> {
    try {
      if (Number(this.connection.readyState) !== 1 || !this.connection.db) {
        return false;
      }
      await this.connection.db.admin().ping();
      return true;
    } catch {
      return false;
    }
  }

  private async probeRabbitMq(): Promise<'up' | 'down' | 'skipped'> {
    const queues = this.config?.get<QueuesConfig>('queues');
    const media = this.config?.get<MediaConfig>('media');
    if (!queues?.durableAsyncEnabled || !media?.rabbitUrl) {
      return 'skipped';
    }

    try {
      const connection = await amqp.connect(media.rabbitUrl, { timeout: 1500 });
      await connection.close().catch(() => undefined);
      return 'up';
    } catch {
      return 'down';
    }
  }
}
