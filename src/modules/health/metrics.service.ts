import { Injectable } from '@nestjs/common';
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

@Injectable()
export class MetricsService {
  private readonly registry = new Registry();
  private readonly httpDuration: Histogram<string>;
  private readonly httpRequests: Counter<string>;
  private readonly behaviorPublished: Counter<string>;
  private readonly behaviorFailed: Counter<string>;
  private readonly externalQuotaUsed: Counter<string>;
  private readonly externalQuotaBlocked: Counter<string>;
  private readonly placesCacheEvents: Counter<string>;
  private readonly queueDlqDepth: Gauge<string>;
  private readonly queueJobsTotal: Counter<string>;

  constructor() {
    collectDefaultMetrics({ register: this.registry });
    this.httpDuration = new Histogram({
      name: 'travelbag_http_request_duration_seconds',
      help: 'HTTP request duration in seconds.',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [this.registry],
    });
    this.httpRequests = new Counter({
      name: 'travelbag_http_requests_total',
      help: 'Total HTTP requests served.',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });
    this.behaviorPublished = new Counter({
      name: 'travelbag_behavior_events_published_total',
      help: 'Confirmed Kafka behavior events.',
      labelNames: ['type'],
      registers: [this.registry],
    });
    this.behaviorFailed = new Counter({
      name: 'travelbag_behavior_events_failed_total',
      help: 'Failed Kafka behavior events.',
      labelNames: ['type'],
      registers: [this.registry],
    });
    this.externalQuotaUsed = new Counter({
      name: 'travelbag_external_quota_used_total',
      help: 'External API calls consumed within daily budget.',
      labelNames: ['provider', 'endpoint'],
      registers: [this.registry],
    });
    this.externalQuotaBlocked = new Counter({
      name: 'travelbag_external_quota_blocked_total',
      help: 'External API calls blocked by daily budget cap.',
      labelNames: ['provider', 'endpoint'],
      registers: [this.registry],
    });
    this.placesCacheEvents = new Counter({
      name: 'travelbag_places_cache_events_total',
      help: 'Google Places cache hit/miss outcomes.',
      labelNames: ['endpoint', 'outcome'],
      registers: [this.registry],
    });
    this.queueDlqDepth = new Gauge({
      name: 'travelbag_queue_dlq_messages',
      help: 'Current message depth in RabbitMQ dead-letter queues.',
      labelNames: ['queue'],
      registers: [this.registry],
    });
    this.queueJobsTotal = new Counter({
      name: 'travelbag_queue_jobs_total',
      help: 'Background queue job outcomes.',
      labelNames: ['queue', 'outcome'],
      registers: [this.registry],
    });
  }

  observeHttp(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    const labels = {
      method,
      route,
      status_code: String(statusCode),
    };
    this.httpDuration.observe(labels, durationSeconds);
    this.httpRequests.inc(labels);
  }

  recordBehaviorEventPublished(type: string): void {
    this.behaviorPublished.inc({ type });
  }

  recordBehaviorEventFailed(type: string): void {
    this.behaviorFailed.inc({ type });
  }

  recordExternalQuotaUsed(provider: string, endpoint: string): void {
    this.externalQuotaUsed.inc({ provider, endpoint });
  }

  recordExternalQuotaBlocked(provider: string, endpoint: string): void {
    this.externalQuotaBlocked.inc({ provider, endpoint });
  }

  recordPlacesCache(endpoint: string, outcome: 'hit' | 'miss'): void {
    this.placesCacheEvents.inc({ endpoint, outcome });
  }

  setQueueDlqDepth(queue: string, count: number): void {
    this.queueDlqDepth.set({ queue }, count);
  }

  recordQueueJob(queue: string, outcome: 'done' | 'retry' | 'failed'): void {
    this.queueJobsTotal.inc({ queue, outcome });
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
