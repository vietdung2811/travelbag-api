import { Injectable } from '@nestjs/common';
import {
  Counter,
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

  get contentType(): string {
    return this.registry.contentType;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
