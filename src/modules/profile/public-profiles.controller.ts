import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { ProfilePostsQueryDto } from '../social/dto/social.dto';
import { FeedResponseDto } from '../social/dto/social-response.dto';
import { SocialService } from '../social/social.service';
import { PublicProfileResponseDto } from './dto/profile-response.dto';
import { ProfileService } from './profile.service';

@ApiTags('profiles')
@ApiBearerAuth()
@Controller('profiles')
export class PublicProfilesController {
  constructor(
    private readonly profiles: ProfileService,
    private readonly social: SocialService,
  ) {}

  @Get(':id')
  @ApiOperation({ summary: 'Read the public fields of another account' })
  @ApiOkResponse({ type: PublicProfileResponseDto })
  @ApiErrors(401, 404)
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<PublicProfileResponseDto> {
    return this.profiles.getPublic(user.id, id);
  }

  @Get(':id/posts')
  @ApiParam({ name: 'id', type: String, example: '665f1c2b9a1e4b0000001001' })
  @ApiOperation({ summary: 'Published recaps by an account' })
  @ApiOkResponse({ type: FeedResponseDto })
  @ApiErrors(400, 401, 404)
  posts(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query() query: ProfilePostsQueryDto,
  ): Promise<FeedResponseDto> {
    return this.social.feed(user.id, 'mine', query.cursor, id);
  }
}
