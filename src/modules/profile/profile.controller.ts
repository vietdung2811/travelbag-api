import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { ProfileWriteDto } from './dto/profile-write.dto';
import { ProfileService } from './profile.service';

@ApiTags('profile')
@ApiBearerAuth()
@Controller('profile')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Read the signed-in account profile' })
  @ApiErrors(401, 404)
  get(@CurrentUser() user: AuthUser): Promise<ProfileResponseDto> {
    return this.profiles.get(user.id);
  }

  @Put()
  @RateLimit('trip-sharing')
  @ApiOperation({
    summary: 'Save profile fields with an expected profile version',
  })
  @ApiErrors(400, 401, 404, 409, 429, 503)
  update(
    @CurrentUser() user: AuthUser,
    @Body() input: ProfileWriteDto,
  ): Promise<ProfileResponseDto> {
    return this.profiles.update(user.id, input);
  }
}
