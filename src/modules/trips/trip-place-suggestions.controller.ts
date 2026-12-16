import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { TripPlaceSuggestionsQueryDto } from '../places/dto/places.dto';
import { PlacesService } from '../places/places.service';
import { ItineraryService } from './itinerary.service';

@ApiTags('places')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@UseGuards(TripAccessGuard)
@Controller('trips/:tripId/place-suggestions')
export class TripPlaceSuggestionsController {
  constructor(
    private readonly places: PlacesService,
    private readonly itinerary: ItineraryService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Suggest places for a trip or near anchor stops' })
  @ApiErrors(400, 401, 404, 422, 429, 503)
  async suggest(
    @Req() request: AuthenticatedRequest,
    @Query() query: TripPlaceSuggestionsQueryDto,
  ) {
    const trip = request.trip!;
    const days = await this.itinerary.findByTrip(trip.id);
    return this.places.suggestForTrip(trip, days, query);
  }
}
