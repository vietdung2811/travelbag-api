import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { TripSharingService } from './trip-sharing.service';

@ApiTags('invitations')
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly sharing: TripSharingService) {}

  @Public()
  @Get(':token')
  @ApiOperation({ summary: 'Preview an invitation link without signing in' })
  preview(@Param('token') token: string) {
    return this.sharing.preview(token);
  }

  @Post(':token/join')
  @RateLimit('trip-sharing')
  @HttpCode(200)
  @ApiOperation({ summary: 'Join the trip as a member' })
  join(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.sharing.join(user.id, token);
  }
}
