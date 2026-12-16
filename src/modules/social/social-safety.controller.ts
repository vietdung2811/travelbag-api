import { Body, Controller, HttpCode, Param, Post, Put } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { ReactionDto, ReportPostDto } from './dto/social.dto';
import { SocialSafetyService } from './social-safety.service';

@ApiTags('social')
@ApiBearerAuth()
@Controller('social')
export class SocialSafetyController {
  constructor(private readonly safety: SocialSafetyService) {}

  @Put('users/:id/block')
  @HttpCode(204)
  @RateLimit('trip-sharing')
  @ApiOperation({
    summary: 'Block or unblock an author from your social feeds',
  })
  @ApiNoContentResponse()
  @ApiErrors(400, 401, 404, 429)
  async block(
    @CurrentUser() user: AuthUser,
    @Param('id') authorId: string,
    @Body() input: ReactionDto,
  ): Promise<void> {
    await this.safety.setBlocked(user.id, authorId, input.active);
  }

  @Post('posts/:id/reports')
  @HttpCode(202)
  @RateLimit('trip-sharing')
  @ApiOperation({ summary: 'Report a published post for moderation' })
  @ApiAcceptedResponse()
  @ApiErrors(400, 401, 404, 429)
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id') postId: string,
    @Body() input: ReportPostDto,
  ): Promise<void> {
    await this.safety.report(user.id, postId, input);
  }
}
