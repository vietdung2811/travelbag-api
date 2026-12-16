import { Body, Controller, HttpCode, Post, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import {
  RegisterPushDeviceDto,
  UnregisterPushDeviceDto,
} from './dto/notifications.dto';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('push-devices')
export class PushDevicesController {
  @Put()
  @HttpCode(204)
  @ApiOperation({ summary: 'Register a push device token (stub 204)' })
  @ApiNoContentResponse()
  @ApiErrors(400, 401)
  register(
    @CurrentUser() _user: AuthUser,
    @Body() _input: RegisterPushDeviceDto,
  ): void {
    void _user;
    void _input;
  }

  @Post('unregister')
  @HttpCode(204)
  @ApiOperation({ summary: 'Unregister a push device token (stub 204)' })
  @ApiNoContentResponse()
  @ApiErrors(400, 401)
  unregister(
    @CurrentUser() _user: AuthUser,
    @Body() _input: UnregisterPushDeviceDto,
  ): void {
    void _user;
    void _input;
  }
}
