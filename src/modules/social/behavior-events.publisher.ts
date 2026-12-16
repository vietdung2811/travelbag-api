import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer, logLevel } from 'kafkajs';
import type { AppConfig, KafkaConfig } from '../../config/configuration';
import { MetricsService } from '../health/metrics.service';

export const BEHAVIOR_EVENT_TYPES = {
  PostImpression: 'post_impression',
  PostOpen: 'post_open',
  PostDwell: 'post_dwell',
  Like: 'like',
  Comment: 'comment',
  Save: 'save',
  Report: 'report',
  BlockAuthor: 'block_author',
} as const;

export type BehaviorEventType =
  (typeof BEHAVIOR_EVENT_TYPES)[keyof typeof BEHAVIOR_EVENT_TYPES];

export type BehaviorEvent = {
  eventId: string;
  type: BehaviorEventType;
  actorUserId: string;
  occurredAt: string;
  receivedAt: string;
  postId?: string | null;
  targetUserId?: string | null;
  filter?: string | null;
  position?: number | null;
  durationMs?: number | null;
  active?: boolean | null;
  operation?: string | null;
  reason?: string | null;
  recommendationRequestId?: string | null;
  impressionId?: string | null;
  rankingVersion?: string | null;
  surface?: string | null;
  schemaVersion: 1;
};

export type KafkaHealthStatus = {
  enabled: boolean;
  healthy: boolean;
  error?: string;
};

@Injectable()
export class BehaviorEventsPublisher implements OnModuleDestroy {
  private readonly logger = new Logger(BehaviorEventsPublisher.name);
  private readonly config: KafkaConfig;
  private kafka: Kafka | null = null;
  private producer: Producer | null = null;
  private connectPromise: Promise<Producer> | null = null;

  constructor(
    config: ConfigService<AppConfig, true>,
    private readonly metrics: MetricsService,
  ) {
    this.config = config.get('kafka', { infer: true });
  }

  get enabled(): boolean {
    return this.brokers().length > 0;
  }

  async publish(event: BehaviorEvent): Promise<void> {
    if (!this.enabled) {
      this.metrics.recordBehaviorEventFailed(event.type);
      throw new Error('Kafka bootstrap servers are not configured.');
    }

    const topic = this.topicFor(event.type);
    try {
      const producer = await this.getProducer();
      await producer.send({
        topic,
        acks: -1,
        timeout: 5000,
        messages: [
          {
            key: event.actorUserId,
            value: JSON.stringify(event),
          },
        ],
      });
      this.metrics.recordBehaviorEventPublished(event.type);
    } catch (error) {
      this.metrics.recordBehaviorEventFailed(event.type);
      this.logger.error(
        `Failed to publish behavior event ${event.eventId} (${event.type}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    }
  }

  async publishBestEffort(event: BehaviorEvent): Promise<void> {
    if (!this.enabled) {
      return;
    }
    try {
      await this.publish(event);
    } catch (error) {
      this.logger.error(
        `Business action persisted but behavior event ${event.eventId} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async checkHealth(): Promise<KafkaHealthStatus> {
    if (!this.enabled) {
      return { enabled: false, healthy: true };
    }

    const admin = this.getClient().admin();
    try {
      await admin.connect();
      await admin.fetchTopicMetadata();
      return { enabled: true, healthy: true };
    } catch (error) {
      return {
        enabled: true,
        healthy: false,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      await admin.disconnect().catch(() => undefined);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.producer) {
      await this.producer.disconnect().catch(() => undefined);
      this.producer = null;
      this.connectPromise = null;
    }
  }

  private topicFor(type: BehaviorEventType): string {
    if (type === BEHAVIOR_EVENT_TYPES.PostImpression) {
      return this.config.impressionsTopic;
    }
    if (type === BEHAVIOR_EVENT_TYPES.BlockAuthor) {
      return this.config.userContextTopic;
    }
    return this.config.interactionsTopic;
  }

  private brokers(): string[] {
    return this.config.bootstrapServers
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }

  private getClient(): Kafka {
    if (!this.kafka) {
      this.kafka = new Kafka({
        clientId: 'travelbag-api',
        brokers: this.brokers(),
        connectionTimeout: 3000,
        requestTimeout: 5000,
        retry: { retries: 1 },
        logLevel: logLevel.NOTHING,
      });
    }
    return this.kafka;
  }

  private async getProducer(): Promise<Producer> {
    if (this.producer) {
      return this.producer;
    }
    if (!this.connectPromise) {
      const producer = this.getClient().producer({ idempotent: true });
      this.connectPromise = producer
        .connect()
        .then(() => {
          this.producer = producer;
          return producer;
        })
        .catch((error) => {
          this.connectPromise = null;
          throw error;
        });
    }
    return this.connectPromise;
  }
}
