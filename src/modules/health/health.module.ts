import { Module } from '@nestjs/common';
import { SocialModule } from '../social/social.module';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [SocialModule],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
