import { Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import {
  FriendTripInvitationResponseDto,
  JoinedTripResponseDto,
} from './dto/friend-trip-invitation-response.dto';
import { FriendTripInvitationsService } from './friend-trip-invitations.service';

@ApiTags('trip-invitations')
@ApiBearerAuth()
@Controller('trip-invitations')
export class TripInvitationsController {
  constructor(private readonly invitations: FriendTripInvitationsService) {}

  @Get()
  @ApiOperation({ summary: 'Pending friend invitations for the caller' })
  @ApiErrors(401)
  list(
    @CurrentUser() user: AuthUser,
  ): Promise<FriendTripInvitationResponseDto[]> {
    return this.invitations.list(user.id);
  }

  @Post(':id/accept')
  @RateLimit('trip-sharing')
  @HttpCode(200)
  @ApiOperation({ summary: 'Join the trip and mark the invitation accepted' })
  @ApiErrors(401, 404, 409, 429)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<JoinedTripResponseDto> {
    return this.invitations.accept(user.id, id);
  }

  @Delete(':id')
  @RateLimit('trip-sharing')
  @HttpCode(204)
  @ApiOperation({ summary: 'Decline an invitation; already gone is still 204' })
  @ApiErrors(401)
  async decline(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.invitations.decline(user.id, id);
  }
}
