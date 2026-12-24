import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/node';
import type { ObservabilityConfig } from '../../config/configuration';

@Injectable()
export class SentryService implements OnModuleDestroy {
  private readonly logger = new Logger(SentryService.name);
  private readonly enabled: boolean;

  constructor(config: ConfigService) {
    const obs = config.get<ObservabilityConfig>('observability');
    const dsn = obs?.sentryDsn?.trim() ?? '';
    this.enabled = dsn.length > 0 && process.env.NODE_ENV !== 'test';

    if (this.enabled) {
      Sentry.init({
        dsn,
        environment: obs?.sentryEnvironment ?? 'production',
        release: obs?.appVersion ?? '1.0.0',
        tracesSampleRate: 0.1,
      });
      this.logger.log(
        `Sentry error tracking enabled (${obs?.sentryEnvironment ?? 'production'})`,
      );
    }
  }

  captureException(
    exception: unknown,
    context?: Record<string, unknown>,
  ): void {
    if (!this.enabled) {
      return;
    }
    Sentry.withScope((scope) => {
      if (context) {
        for (const [key, value] of Object.entries(context)) {
          if (value !== undefined) {
            scope.setExtra(key, value);
          }
        }
      }
      Sentry.captureException(exception);
    });
  }

  async flush(timeoutMs = 2_000): Promise<void> {
    if (!this.enabled) {
      return;
    }
    await Sentry.flush(timeoutMs).catch(() => undefined);
  }

  async onModuleDestroy(): Promise<void> {
    await this.flush();
  }
}
