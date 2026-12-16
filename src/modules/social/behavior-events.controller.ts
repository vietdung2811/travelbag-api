import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { BehaviorEventsService } from './behavior-events.service';
import { BatchBehaviorEventsDto } from './dto/social.dto';
import { AcceptedBatchResponseDto } from './dto/social-response.dto';

@ApiTags('social')
@ApiBearerAuth()
@Controller('social/events')
export class BehaviorEventsController {
  constructor(private readonly events: BehaviorEventsService) {}

  @Post('batch')
  @HttpCode(202)
  @RateLimit('tracking')
  @ApiOperation({
    summary: 'Publish a batch of feed telemetry events to Kafka',
  })
  @ApiAcceptedResponse({ type: AcceptedBatchResponseDto })
  @ApiErrors(400, 401, 429, 503)
  batch(
    @CurrentUser() user: AuthUser,
    @Body() input: BatchBehaviorEventsDto,
  ): Promise<AcceptedBatchResponseDto> {
    return this.events.ingestBatch(user.id, input);
  }
}
