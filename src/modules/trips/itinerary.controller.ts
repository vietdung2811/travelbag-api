import {
  Body,
  Controller,
  Delete,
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
import { TripRoles } from '../../common/decorators/trip-roles.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { AddTripPlaceDto } from './dto/add-trip-place.dto';
import { RemoveTripPlaceDto } from './dto/remove-trip-place.dto';
import { ReorderPlacesDto } from './dto/reorder-places.dto';
import { UpdateTripPlaceDto } from './dto/update-trip-place.dto';
import { ItineraryService } from './itinerary.service';

@ApiTags('itinerary')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId/days/:dayId/places')
@UseGuards(TripAccessGuard)
export class ItineraryController {
  constructor(private readonly itinerary: ItineraryService) {}

  @Post()
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a stop to a day; requires the current day version',
  })
  add(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Body() input: AddTripPlaceDto,
  ) {
    return this.itinerary.addPlace(request.trip!, dayId, input, user.id);
  }

  @Patch(':placeId')
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @ApiOperation({
    summary:
      'Edit a stop; omitted times keep their stored value, an empty string clears them',
  })
  update(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('placeId') placeId: string,
    @Body() input: UpdateTripPlaceDto,
  ) {
    return this.itinerary.updatePlace(
      request.trip!,
      dayId,
      placeId,
      input,
      user.id,
    );
  }

  @Delete(':placeId')
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @ApiOperation({
    summary: 'Remove a stop and renumber the remaining positions',
  })
  remove(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Param('placeId') placeId: string,
    @Body() input: RemoveTripPlaceDto,
  ) {
    return this.itinerary.removePlace(
      request.trip!,
      dayId,
      placeId,
      input.expectedVersion,
      user.id,
    );
  }

  @Post('order')
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reorder a day; the list must contain every stop exactly once',
  })
  reorder(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('dayId') dayId: string,
    @Body() input: ReorderPlacesDto,
  ) {
    return this.itinerary.reorder(
      request.trip!,
      dayId,
      input.placeIds,
      input.expectedVersion,
      user.id,
    );
  }
}
