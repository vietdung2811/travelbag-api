import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { FriendRevisionDto, SearchFriendsDto } from './dto/friends.dto';
import { FriendPerson, FriendsService } from './friends.service';

type FriendAvatar = { avatarUrl: string | null; expiresAt: Date | null };

@ApiTags('friends')
@ApiBearerAuth()
@Controller('friends')
export class FriendsController {
  constructor(private readonly friends: FriendsService) {}

  @Get()
  @ApiOperation({ summary: 'List friends, incoming and outgoing requests' })
  @ApiErrors(401)
  list(@CurrentUser() user: AuthUser) {
    return this.friends.list(user.id);
  }

  @Get('search')
  @ApiOperation({ summary: 'Find one account by its complete email' })
  @ApiErrors(400, 401)
  search(
    @CurrentUser() user: AuthUser,
    @Query() query: SearchFriendsDto,
  ): Promise<FriendPerson[]> {
    return this.friends.search(user.id, query.email);
  }

  @Get(':otherId')
  @ApiOperation({ summary: 'Read the relationship to a known account' })
  @ApiErrors(400, 401, 404)
  get(
    @CurrentUser() user: AuthUser,
    @Param('otherId') otherId: string,
  ): Promise<FriendPerson> {
    return this.friends.get(user.id, otherId);
  }

  @Get(':otherId/avatar')
  @ApiOperation({
    summary: 'Signed avatar URL for a known account',
  })
  @ApiErrors(401, 404)
  avatar(@Param('otherId') otherId: string): Promise<FriendAvatar> {
    return this.friends.avatar(otherId);
  }

  @Post(':otherId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a request, or return the existing relation' })
  @ApiErrors(400, 401, 404)
  send(
    @CurrentUser() user: AuthUser,
    @Param('otherId') otherId: string,
  ): Promise<FriendPerson> {
    return this.friends.send(user.id, otherId);
  }

  @Post(':otherId/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Recipient accepts a pending request' })
  @ApiErrors(400, 401, 403, 404, 409)
  accept(
    @CurrentUser() user: AuthUser,
    @Param('otherId') otherId: string,
    @Body() input: FriendRevisionDto,
  ): Promise<FriendPerson> {
    return this.friends.accept(user.id, otherId, input.revision);
  }

  @Delete(':otherId')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Remove a friend, decline an incoming or cancel an outgoing request',
  })
  @ApiErrors(400, 401, 404, 409)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('otherId') otherId: string,
    @Query() query: FriendRevisionDto,
  ): Promise<void> {
    await this.friends.remove(user.id, otherId, query.revision);
  }
}
