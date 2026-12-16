import { Controller, Get, Header, Param, Put, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import {
  MarkAllReadResponseDto,
  MarkReadResponseDto,
  NotificationsPageDto,
  NotificationsQueryDto,
  UnreadCountDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List paginated notifications for the current user',
  })
  @ApiOkResponse({ type: NotificationsPageDto })
  @ApiErrors(400, 401)
  list(
    @CurrentUser() user: AuthUser,
    @Query() query: NotificationsQueryDto,
  ): Promise<NotificationsPageDto> {
    return this.notifications.list(user.id, query.cursor);
  }

  @Get('unread-count')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Count unread notifications for the current user' })
  @ApiOkResponse({ type: UnreadCountDto })
  @ApiErrors(401)
  unreadCount(@CurrentUser() user: AuthUser): Promise<UnreadCountDto> {
    return this.notifications.unreadCount(user.id);
  }

  @Put('read-all')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Mark all notifications as read' })
  @ApiOkResponse({ type: MarkAllReadResponseDto })
  @ApiErrors(401)
  markAllRead(@CurrentUser() user: AuthUser): Promise<MarkAllReadResponseDto> {
    return this.notifications.markAllRead(user.id);
  }

  @Put(':id/read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Mark a single notification as read' })
  @ApiOkResponse({ type: MarkReadResponseDto })
  @ApiErrors(401, 404)
  markRead(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<MarkReadResponseDto> {
    return this.notifications.markRead(user.id, id);
  }
}
