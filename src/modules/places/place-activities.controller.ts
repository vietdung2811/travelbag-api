import { Controller, Get, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { PlacesService } from './places.service';

@ApiTags('places')
@ApiBearerAuth()
@Controller('place-activities')
export class PlaceActivitiesController {
  constructor(private readonly places: PlacesService) {}

  @Get()
  @Header('Cache-Control', 'private, max-age=86400')
  @ApiOperation({ summary: 'Return the static place activities catalog' })
  @ApiErrors(401)
  list() {
    return this.places.activities();
  }
}
