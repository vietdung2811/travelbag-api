import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { BehaviorEventsPublisher } from '../social/behavior-events.publisher';

export type HealthCheckResult = {
  healthy: boolean;
  body: {
    status: 'ok' | 'degraded';
    uptime: number;
    checks: { mongodb: 'up' | 'down' };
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
export class HealthService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly kafka: BehaviorEventsPublisher,
  ) {}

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
}
