import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { CommunityItinerariesResponseDto } from './dto/social-response.dto';
import { CommunityItinerariesService } from './community-itineraries.service';

@ApiTags('social')
@ApiBearerAuth()
@Controller('social/community')
export class CommunityItinerariesController {
  constructor(private readonly community: CommunityItinerariesService) {}

  @Get('itineraries')
  @ApiOperation({
    summary: 'Suggested itineraries from friends and popular community recaps',
  })
  @ApiOkResponse({ type: CommunityItinerariesResponseDto })
  @ApiErrors(401)
  list(
    @CurrentUser() user: AuthUser,
  ): Promise<CommunityItinerariesResponseDto> {
    return this.community.list(user.id);
  }
}
