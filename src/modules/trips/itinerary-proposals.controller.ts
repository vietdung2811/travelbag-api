import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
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
import { TripRoles } from '../../common/decorators/trip-roles.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { TripRole } from '../../shared/enums/trip-role.enum';
import {
  CreateChangeRequestDto,
  ListChangeRequestsQueryDto,
  ReviewChangeRequestDto,
  VoteChangeRequestDto,
} from './dto/change-request.dto';
import { ItineraryProposalsService } from './itinerary-proposals.service';

@ApiTags('itinerary')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId/days/:dayId/proposals')
@UseGuards(TripAccessGuard)
export class ItineraryProposalsController {
  constructor(private readonly proposals: ItineraryProposalsService) {}

  @Get()
  @ApiOperation({
    summary: 'List change proposals and group votes for an itinerary day',
  })
  list(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Query() query: ListChangeRequestsQueryDto,
  ) {
    return this.proposals.list(
      request.trip!,
      dayId,
      user.id,
      query.status ?? 'pending',
    );
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Submit a change proposal for group voting and owner approval',
  })
  create(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Body() input: CreateChangeRequestDto,
  ) {
    return this.proposals.create(request.trip!, dayId, user.id, input);
  }

  @Put(':proposalId/vote')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cast, change, or clear a group vote (up/down) on a proposal',
  })
  vote(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('proposalId') proposalId: string,
    @Body() input: VoteChangeRequestDto,
  ) {
    return this.proposals.vote(
      request.trip!,
      dayId,
      proposalId,
      user.id,
      input.value ?? null,
    );
  }

  @Post(':proposalId/approve')
  @TripRoles(TripRole.Owner)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Approve and apply a pending change proposal (owner only)',
  })
  approve(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('proposalId') proposalId: string,
    @Body() input: ReviewChangeRequestDto,
  ) {
    return this.proposals.approve(
      request.trip!,
      dayId,
      proposalId,
      user.id,
      input,
    );
  }

  @Post(':proposalId/reject')
  @TripRoles(TripRole.Owner)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reject a pending change proposal (owner only)',
  })
  reject(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('proposalId') proposalId: string,
    @Body() input: ReviewChangeRequestDto,
  ) {
    return this.proposals.reject(
      request.trip!,
      dayId,
      proposalId,
      user.id,
      input,
    );
  }

  @Delete(':proposalId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Cancel a pending proposal (proposer or trip owner)',
  })
  async cancel(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('proposalId') proposalId: string,
  ): Promise<void> {
    await this.proposals.cancel(request.trip!, dayId, proposalId, user.id);
  }
}
