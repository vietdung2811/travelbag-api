import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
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
import { TripRole } from '../../shared/enums/trip-role.enum';
import { ChangeMemberRoleDto } from './dto/change-member-role.dto';
import { InviteMemberDto } from './dto/invite-member.dto';
import { TripSharingService } from './trip-sharing.service';

@ApiTags('trip-sharing')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId')
@UseGuards(TripAccessGuard)
export class TripSharingController {
  constructor(private readonly sharing: TripSharingService) {}

  @Get('members')
  @ApiOperation({
    summary: 'List the owner and every member; non-members receive 404',
  })
  members(@Req() request: AuthenticatedRequest, @CurrentUser() user: AuthUser) {
    return this.sharing.members(request.trip!, user.id);
  }

  @Post('members')
  @TripRoles(TripRole.Owner)
  @RateLimit('trip-sharing')
  @HttpCode(201)
  @ApiOperation({ summary: 'Add an existing account by email' })
  invite(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: InviteMemberDto,
  ) {
    return this.sharing.inviteByEmail(request.trip!, user.id, input);
  }

  @Patch('members/:memberId')
  @TripRoles(TripRole.Owner)
  @RateLimit('trip-sharing')
  @HttpCode(204)
  @ApiOperation({ summary: 'Change a member role to editor or member' })
  async changeRole(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('memberId') memberId: string,
    @Body() input: ChangeMemberRoleDto,
  ): Promise<void> {
    await this.sharing.changeRole(request.trip!, user.id, memberId, input);
  }

  @Delete('members/:memberId')
  @RateLimit('trip-sharing')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a member, or leave the trip yourself' })
  async remove(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    await this.sharing.remove(request.trip!, user.id, memberId);
  }

  @Post('invitation')
  @TripRoles(TripRole.Owner)
  @RateLimit('trip-sharing')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create or rotate the 7-day invitation link' })
  invitation(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
  ) {
    return this.sharing.createInvitation(request.trip!, user.id);
  }

  @Delete('invitation')
  @TripRoles(TripRole.Owner)
  @RateLimit('trip-sharing')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke the current invitation link' })
  async revoke(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    await this.sharing.revokeInvitation(request.trip!, user.id);
  }
}
