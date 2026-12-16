import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { IfMatch } from '../../common/decorators/if-match.decorator';
import { TripRoles } from '../../common/decorators/trip-roles.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { CreateTripDto } from './dto/create-trip.dto';
import { TripLifecycleDto } from './dto/trip-lifecycle.dto';
import { UpdateTripDto } from './dto/update-trip.dto';
import { TripsService } from './trips.service';

@ApiTags('trips')
@ApiBearerAuth()
@Controller('trips')
export class TripsController {
  constructor(private readonly trips: TripsService) {}

  @Get('summaries')
  @ApiOperation({ summary: 'List the trips the signed-in user belongs to' })
  summaries(@CurrentUser() user: AuthUser) {
    return this.trips.summaries(user.id);
  }

  @Get()
  @ApiOperation({
    summary: 'List the full trips the signed-in user belongs to',
  })
  list(@CurrentUser() user: AuthUser) {
    return this.trips.list(user.id);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a trip with client-generated id and version 1',
  })
  create(@CurrentUser() user: AuthUser, @Body() input: CreateTripDto) {
    return this.trips.create(user.id, input);
  }

  @Get(':tripId')
  @UseGuards(TripAccessGuard)
  @ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
  @ApiOperation({ summary: 'Read one trip; non-members receive 404' })
  get(@Req() request: AuthenticatedRequest, @CurrentUser() user: AuthUser) {
    return this.trips.view(request.trip!, user.id);
  }

  @Patch(':tripId')
  @UseGuards(TripAccessGuard)
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
  @ApiOperation({
    summary:
      'Edit a trip with an expected version; days are optional for older clients',
  })
  update(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: UpdateTripDto,
  ) {
    return this.trips.update(request.trip!, user.id, input);
  }

  @Post(':tripId/start')
  @UseGuards(TripAccessGuard)
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(200)
  @ApiParam({ name: 'tripId', type: String, example: 'seed-trip-hanoi' })
  @ApiOperation({ summary: 'Move a draft trip to active' })
  start(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: TripLifecycleDto,
  ) {
    return this.trips.start(request.trip!, user.id, input);
  }

  @Post(':tripId/complete')
  @UseGuards(TripAccessGuard)
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(200)
  @ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
  @ApiOperation({ summary: 'Move an active trip to completed' })
  complete(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: TripLifecycleDto,
  ) {
    return this.trips.complete(request.trip!, user.id, input);
  }

  @Delete(':tripId')
  @UseGuards(TripAccessGuard)
  @TripRoles(TripRole.Owner)
  @HttpCode(204)
  @ApiParam({ name: 'tripId', type: String, example: 'seed-trip-hanoi' })
  @ApiHeader({ name: 'If-Match', required: true, example: '"1"' })
  @ApiOperation({
    summary: 'Delete a trip; requires If-Match with the current version',
  })
  async remove(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @IfMatch() version: number,
  ): Promise<void> {
    await this.trips.delete(request.trip!, user.id, version);
  }
}
