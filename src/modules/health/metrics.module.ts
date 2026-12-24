import { Global, Module } from '@nestjs/common';
import { SentryService } from '../../common/observability/sentry.service';
import { MetricsService } from './metrics.service';

@Global()
@Module({
  providers: [MetricsService, SentryService],
  exports: [MetricsService, SentryService],
})
export class MetricsModule {}
