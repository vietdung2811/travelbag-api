import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import {
  AreaAutocompleteDto,
  AreaAutocompleteResponseDto,
  HometownDetailsResponseDto,
  NearbyPlacesDto,
  NearbyPlacesResponseDto,
  PlaceAutocompleteDto,
  PlaceAutocompleteResponseDto,
  PlaceDetailsDto,
  PlaceDetailsResponseDto,
  TrendingPlacesQueryDto,
} from './dto/places.dto';
import { PlacesService } from './places.service';

@ApiTags('places')
@ApiBearerAuth()
@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  @RateLimit('places-search')
  @Post('autocomplete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Search places via Google Places proxy' })
  @ApiOkResponse({ type: PlaceAutocompleteResponseDto })
  @ApiErrors(400, 401, 429, 503)
  autocomplete(
    @Body() input: PlaceAutocompleteDto,
  ): Promise<PlaceAutocompleteResponseDto> {
    return this.places.autocomplete(input);
  }

  @RateLimit('places-search')
  @Post('area-autocomplete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Search cities, provinces, countries or regions' })
  @ApiOkResponse({ type: AreaAutocompleteResponseDto })
  @ApiErrors(400, 401, 429, 503)
  areaAutocomplete(
    @Body() input: AreaAutocompleteDto,
  ): Promise<AreaAutocompleteResponseDto> {
    return this.places.areaAutocomplete(input);
  }

  @RateLimit('places-details')
  @Post('details')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resolve cached or live Google Place details' })
  @ApiOkResponse({ type: PlaceDetailsResponseDto })
  @ApiErrors(400, 401, 404, 429, 503)
  details(@Body() input: PlaceDetailsDto): Promise<PlaceDetailsResponseDto> {
    return this.places.details(input);
  }

  @RateLimit('places-details')
  @Post('hometown-details')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resolve a Google hometown area without caching' })
  @ApiOkResponse({ type: HometownDetailsResponseDto })
  @ApiErrors(400, 401, 404, 429, 503)
  hometownDetails(
    @Body() input: PlaceDetailsDto,
  ): Promise<HometownDetailsResponseDto> {
    return this.places.hometownDetails(input);
  }

  @RateLimit('places-search')
  @Post('nearby')
  @HttpCode(200)
  @ApiOperation({ summary: 'Find nearby POIs or area around coordinates' })
  @ApiOkResponse({ type: NearbyPlacesResponseDto })
  @ApiErrors(400, 401, 429, 503)
  nearby(@Body() input: NearbyPlacesDto): Promise<NearbyPlacesResponseDto> {
    return this.places.nearby(input);
  }

  @Get('trending')
  @ApiOperation({ summary: 'List popular cached places' })
  @ApiErrors(400, 401)
  trending(@Query() query: TrendingPlacesQueryDto) {
    return this.places.trending(query.limit ?? 10, query.countryCode);
  }

  @RateLimit('places-photo')
  @Get(':providerPlaceId/photo')
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOperation({ summary: 'Proxy a Google Place photo without exposing key' })
  @ApiErrors(401, 404, 429, 503)
  async photo(
    @Param('providerPlaceId') providerPlaceId: string,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.places.photo(providerPlaceId);
    response.setHeader('Content-Type', result.contentType);
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.send(result.bytes);
  }
}
