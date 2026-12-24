import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import {
  ApiExcludeEndpoint,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { HealthService } from './health.service';
import { MetricsService } from './metrics.service';

class HealthChecksDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  mongodb!: string;
}

class HealthDto {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status!: string;

  @ApiProperty({ example: 42, description: 'Process uptime in seconds' })
  uptime!: number;

  @ApiProperty({ type: HealthChecksDto })
  checks!: HealthChecksDto;
}

class KafkaHealthDto {
  @ApiProperty({ enum: ['ok', 'degraded', 'disabled'], example: 'disabled' })
  status!: string;

  @ApiProperty({ enum: ['up', 'down', 'disabled'], example: 'disabled' })
  kafka!: string;

  @ApiPropertyOptional()
  error?: string;
}

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthService,
    private readonly metrics: MetricsService,
  ) {}

  @Public()
  @Get('health')
  @ApiTags('health')
  @ApiOperation({ summary: 'Liveness and MongoDB readiness probe' })
  @ApiOkResponse({ type: HealthDto })
  async check(@Res() response: Response): Promise<void> {
    const result = await this.health.check();
    response
      .status(result.healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json(result.body);
  }

  @Public()
  @Get('v1/health')
  @ApiExcludeEndpoint()
  async checkV1(@Res() response: Response): Promise<void> {
    await this.check(response);
  }

  @Public()
  @Get('health/ready')
  @ApiTags('health')
  @ApiOperation({
    summary: 'Zero-downtime readiness probe (returns 503 while draining)',
  })
  async ready(@Res() response: Response): Promise<void> {
    const result = await this.health.checkReadiness();
    response
      .status(result.ready ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json(result.body);
  }

  @Public()
  @Get('v1/health/ready')
  @ApiExcludeEndpoint()
  async readyV1(@Res() response: Response): Promise<void> {
    await this.ready(response);
  }

  @Public()
  @Get('health/kafka')
  @ApiTags('health')
  @ApiOperation({ summary: 'Kafka broker connectivity probe' })
  @ApiOkResponse({ type: KafkaHealthDto })
  async checkKafka(@Res() response: Response): Promise<void> {
    const result = await this.health.checkKafka();
    response
      .status(result.healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json(result.body);
  }

  @Public()
  @Get('v1/health/kafka')
  @ApiExcludeEndpoint()
  async checkKafkaV1(@Res() response: Response): Promise<void> {
    await this.checkKafka(response);
  }

  @Public()
  @Get('metrics')
  @ApiTags('metrics')
  @ApiOperation({ summary: 'Prometheus metrics exposition' })
  async prometheus(@Res() response: Response): Promise<void> {
    await this.health.refreshDlqMetrics();
    response.setHeader('Content-Type', this.metrics.contentType);
    response.status(HttpStatus.OK).send(await this.metrics.render());
  }
}
