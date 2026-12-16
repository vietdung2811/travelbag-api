import {
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { TripRoles } from '../../common/decorators/trip-roles.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { FriendTripInvitationsService } from './friend-trip-invitations.service';

@ApiTags('trip-invitations')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip-hanoi' })
@Controller('trips/:tripId/friend-invitations')
@UseGuards(TripAccessGuard)
export class FriendTripInvitationsController {
  constructor(private readonly invitations: FriendTripInvitationsService) {}

  @Post(':recipientId')
  @TripRoles(TripRole.Owner)
  @RateLimit('trip-sharing')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Invite an accepted friend to the trip; already a member is a no-op',
  })
  @ApiErrors(401, 403, 404)
  async send(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('recipientId') recipientId: string,
  ): Promise<void> {
    await this.invitations.send(request.trip!, user.id, recipientId);
  }
}
