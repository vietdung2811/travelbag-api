import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import type { PlacesConfig } from '../../config/configuration';
import { MetricsService } from '../health/metrics.service';
import {
  ExternalQuotaUsage,
  ExternalQuotaUsageDocument,
} from './external-quota-usage.schema';

export type GoogleQuotaEndpoint =
  'autocomplete' | 'details' | 'nearby' | 'photo';

const QUOTA_RETENTION_MS = 35 * 86_400_000;

const utcDateKey = (now: Date): string => now.toISOString().slice(0, 10);

const isDuplicateKey = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: number }).code === 11000;

@Injectable()
export class GoogleQuotaService {
  private readonly logger = new Logger(GoogleQuotaService.name);
  private readonly config: PlacesConfig;

  constructor(
    config: ConfigService,
    @InjectModel(ExternalQuotaUsage.name)
    private readonly usage: Model<ExternalQuotaUsageDocument>,
    @Optional() private readonly metrics?: MetricsService,
  ) {
    this.config = config.getOrThrow<PlacesConfig>('places');
  }

  async consume(
    endpoint: GoogleQuotaEndpoint,
    now = new Date(),
  ): Promise<void> {
    const cap = this.capFor(endpoint);
    if (cap <= 0) {
      this.block(endpoint, cap);
    }

    const dateKey = utcDateKey(now);
    const incremented = await this.tryIncrement(dateKey, endpoint, cap);
    if (incremented) {
      this.metrics?.recordExternalQuotaUsed('google', endpoint);
      return;
    }

    const existing = await this.usage.findOne({ dateKey, endpoint }).exec();
    if (!existing) {
      try {
        await this.usage.create({
          dateKey,
          endpoint,
          count: 1,
          expiresAt: new Date(now.getTime() + QUOTA_RETENTION_MS),
        });
        this.metrics?.recordExternalQuotaUsed('google', endpoint);
        return;
      } catch (error) {
        if (!isDuplicateKey(error)) {
          throw error;
        }
        const retried = await this.tryIncrement(dateKey, endpoint, cap);
        if (retried) {
          this.metrics?.recordExternalQuotaUsed('google', endpoint);
          return;
        }
      }
    }

    this.block(endpoint, cap);
  }

  private async tryIncrement(
    dateKey: string,
    endpoint: GoogleQuotaEndpoint,
    cap: number,
  ): Promise<boolean> {
    const updated = await this.usage
      .findOneAndUpdate(
        { dateKey, endpoint, count: { $lt: cap } },
        { $inc: { count: 1 } },
        { new: true },
      )
      .exec();
    return updated !== null;
  }

  private capFor(endpoint: GoogleQuotaEndpoint): number {
    const quota = this.config.quota;
    switch (endpoint) {
      case 'autocomplete':
        return quota.autocompleteDailyCap;
      case 'details':
        return quota.detailsDailyCap;
      case 'nearby':
        return quota.nearbyDailyCap;
      case 'photo':
        return quota.photoDailyCap;
    }
  }

  private block(endpoint: GoogleQuotaEndpoint, cap: number): never {
    this.metrics?.recordExternalQuotaBlocked('google', endpoint);
    this.logger.warn(
      `Google Places daily quota reached for ${endpoint} (cap=${cap})`,
    );
    throw new ApiError(
      503,
      'GOOGLE_QUOTA_EXCEEDED',
      'Daily Google Places quota limit has been reached. Please try again tomorrow.',
    );
  }
}
