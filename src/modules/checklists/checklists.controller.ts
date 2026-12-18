import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { TripRoles } from '../../common/decorators/trip-roles.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { ChecklistsService } from './checklists.service';
import {
  ChecklistItemResponseDto,
  ChecklistListResponseDto,
  CreateChecklistItemDto,
  UpdateChecklistItemDto,
} from './dto/checklist.dto';

@ApiTags('trip-checklist')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId/checklist')
@UseGuards(TripAccessGuard)
export class ChecklistsController {
  constructor(private readonly checklists: ChecklistsService) {}

  @Get()
  @ApiOperation({ summary: 'List shared checklist items for a trip' })
  @ApiOkResponse({ type: ChecklistListResponseDto })
  @ApiErrors(401, 404)
  list(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<ChecklistListResponseDto> {
    return this.checklists.list(request.trip!, user.id);
  }

  @Post()
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a checklist item (owner or editor only)' })
  @ApiCreatedResponse({ type: ChecklistItemResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: CreateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.checklists.create(request.trip!, user.id, input);
  }

  @Patch(':itemId')
  @ApiOperation({
    summary:
      'Update a checklist item (members can only toggle checked on items assigned to themselves)',
  })
  @ApiOkResponse({ type: ChecklistItemResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('itemId') itemId: string,
    @Body() input: UpdateChecklistItemDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.checklists.update(request.trip!, user.id, itemId, input);
  }

  @Delete(':itemId')
  @TripRoles(TripRole.Owner, TripRole.Editor)
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a checklist item (owner or editor only)' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async remove(
    @Req() request: AuthenticatedRequest,
    @Param('itemId') itemId: string,
  ): Promise<void> {
    await this.checklists.remove(request.trip!, itemId);
  }
}
