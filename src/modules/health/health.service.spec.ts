import type { Connection } from 'mongoose';
import { BehaviorEventsPublisher } from '../social/behavior-events.publisher';
import { HealthService } from './health.service';
import { MetricsService } from './metrics.service';

describe('HealthService & MetricsService', () => {
  it('reports ok when MongoDB responds to ping and degraded when down', async () => {
    const ping = jest.fn().mockResolvedValue({ ok: 1 });
    const connection = {
      readyState: 1,
      db: { admin: () => ({ ping }) },
    } as unknown as Connection;
    const kafka = {
      checkHealth: jest
        .fn()
        .mockResolvedValue({ enabled: false, healthy: true }),
    } as unknown as BehaviorEventsPublisher;

    const service = new HealthService(connection, kafka);
    const ok = await service.check();
    expect(ok.healthy).toBe(true);
    expect(ok.body.status).toBe('ok');
    expect(ok.body.checks.mongodb).toBe('up');

    ping.mockRejectedValueOnce(new Error('timeout'));
    const degraded = await service.check();
    expect(degraded.healthy).toBe(false);
    expect(degraded.body.status).toBe('degraded');
    expect(degraded.body.checks.mongodb).toBe('down');
  });

  it('reports Kafka disabled, up, or degraded', async () => {
    const checkHealth = jest.fn();
    const service = new HealthService(
      { readyState: 1 } as unknown as Connection,
      { checkHealth } as unknown as BehaviorEventsPublisher,
    );

    checkHealth.mockResolvedValueOnce({ enabled: false, healthy: true });
    expect(await service.checkKafka()).toEqual({
      healthy: true,
      body: { status: 'disabled', kafka: 'disabled' },
    });

    checkHealth.mockResolvedValueOnce({ enabled: true, healthy: true });
    expect(await service.checkKafka()).toEqual({
      healthy: true,
      body: { status: 'ok', kafka: 'up' },
    });

    checkHealth.mockResolvedValueOnce({
      enabled: true,
      healthy: false,
      error: 'ECONNREFUSED',
    });
    expect(await service.checkKafka()).toEqual({
      healthy: false,
      body: { status: 'degraded', kafka: 'down', error: 'ECONNREFUSED' },
    });
  });

  it('renders Prometheus exposition format with HTTP and behavior counters', async () => {
    const metrics = new MetricsService();
    metrics.observeHttp('GET', '/v1/trips', 200, 0.015);
    metrics.recordBehaviorEventPublished('like');
    metrics.recordBehaviorEventFailed('post_impression');

    const output = await metrics.render();
    expect(output).toContain('travelbag_http_requests_total');
    expect(output).toContain('travelbag_http_request_duration_seconds');
    expect(output).toContain('travelbag_behavior_events_published_total');
    expect(output).toContain('travelbag_behavior_events_failed_total');
  });

  it('switches readiness to draining on shutdown and exposes queue DLQ metrics', async () => {
    const ping = jest.fn().mockResolvedValue({ ok: 1 });
    const connection = {
      readyState: 1,
      db: { admin: () => ({ ping }) },
    } as unknown as Connection;
    const kafka = {
      checkHealth: jest
        .fn()
        .mockResolvedValue({ enabled: false, healthy: true }),
    } as unknown as BehaviorEventsPublisher;

    const service = new HealthService(connection, kafka);
    const before = await service.checkReadiness();
    expect(before.ready).toBe(true);
    expect(before.body.status).toBe('ready');

    service.beforeApplicationShutdown();
    const draining = await service.checkReadiness();
    expect(draining.ready).toBe(false);
    expect(draining.body.status).toBe('draining');

    const metrics = new MetricsService();
    metrics.setQueueDlqDepth('media', 2);
    metrics.recordQueueJob('media', 'done');
    const output = await metrics.render();
    expect(output).toContain('travelbag_queue_dlq_messages{queue="media"} 2');
    expect(output).toContain(
      'travelbag_queue_jobs_total{queue="media",outcome="done"} 1',
    );
  });
});
