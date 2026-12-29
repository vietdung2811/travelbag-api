import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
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
import { DayHistoryQueryDto, DayVersionDto } from './dto/day-actions.dto';
import { ItineraryService } from './itinerary.service';

@ApiTags('itinerary')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId/days/:dayId')
@UseGuards(TripAccessGuard)
export class ItineraryDaysController {
  constructor(private readonly itinerary: ItineraryService) {}

  @Post('finalize')
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Finalize an itinerary day so stops cannot be edited',
  })
  finalize(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Body() input: DayVersionDto,
  ) {
    return this.itinerary.finalizeDay(
      request.trip!,
      dayId,
      input.expectedVersion,
      user.id,
    );
  }

  @Post('unfinalize')
  @TripRoles(TripRole.Owner)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Unlock a finalized itinerary day for editing (owner only)',
  })
  unfinalize(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Body() input: DayVersionDto,
  ) {
    return this.itinerary.unfinalizeDay(
      request.trip!,
      dayId,
      input.expectedVersion,
      user.id,
    );
  }

  @Get('history')
  @ApiOperation({
    summary: 'List paginated revision history for an itinerary day',
  })
  history(
    @Req() request: AuthenticatedRequest,
    @Param('dayId') dayId: string,
    @Query() query: DayHistoryQueryDto,
  ) {
    return this.itinerary.history(
      request.trip!,
      dayId,
      query.page ?? 1,
      query.limit ?? 10,
    );
  }

  @Post('history/:version/restore')
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Restore an itinerary day stops to a previous revision snapshot',
  })
  restore(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('version', ParseIntPipe) targetVersion: number,
    @Body() input: DayVersionDto,
  ) {
    return this.itinerary.restoreRevision(
      request.trip!,
      dayId,
      targetVersion,
      input.expectedVersion,
      user.id,
    );
  }
}
