import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { PhotoResponseDto } from '../media/dto/media.dto';
import {
  MemoryAuthorResponseDto,
  MemoryReactorsResponseDto,
  MemoryReactionResponseDto,
  MemoryResponseDto,
} from './dto/memory-response.dto';
import {
  MemoriesListQueryDto,
  MemoryReactionDto,
  MemoryReactorsQueryDto,
  MemoryRequestDto,
  UpdateMemoryDto,
} from './dto/memory.dto';
import { TripMemoriesService } from './trip-memories.service';

@ApiTags('trip-memories')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId/memories')
@UseGuards(TripAccessGuard)
export class TripMemoriesController {
  constructor(private readonly memories: TripMemoriesService) {}

  @Get()
  @ApiOperation({
    summary: 'List the group album with optional sorting and filtering',
  })
  @ApiErrors(401, 404)
  list(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Query() query: MemoriesListQueryDto,
  ): Promise<MemoryResponseDto[]> {
    return this.memories.list(request.trip!, user.id, query);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add a note or check-in; a retried id is idempotent',
  })
  @ApiErrors(400, 401, 404, 409, 503)
  add(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: MemoryRequestDto,
  ): Promise<MemoryResponseDto> {
    return this.memories.add(request.trip!, user.id, input);
  }

  @Get(':memoryId/photo')
  @ApiOperation({
    summary: 'Signed URLs for a memory photo',
  })
  @ApiErrors(401, 404, 503)
  photo(
    @Req() request: AuthenticatedRequest,
    @Param('memoryId') memoryId: string,
  ): Promise<PhotoResponseDto> {
    return this.memories.photo(request.trip!, memoryId);
  }

  @Get(':memoryId/author')
  @ApiOperation({ summary: 'Current author name for a memory' })
  @ApiErrors(401, 404)
  author(
    @Req() request: AuthenticatedRequest,
    @Param('memoryId') memoryId: string,
  ): Promise<MemoryAuthorResponseDto> {
    return this.memories.author(request.trip!, memoryId);
  }

  @Get(':memoryId/reactions')
  @ApiOperation({ summary: 'Paginated reactors for a memory' })
  @ApiErrors(400, 401, 404)
  reactors(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('memoryId') memoryId: string,
    @Query() query: MemoryReactorsQueryDto,
  ): Promise<MemoryReactorsResponseDto> {
    return this.memories.reactors(
      request.trip!,
      user.id,
      memoryId,
      query.emoji,
      query.cursor,
    );
  }

  @Put(':memoryId/reaction')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Set or clear the caller reaction with a supported emoji',
  })
  @ApiErrors(400, 401, 404)
  react(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('memoryId') memoryId: string,
    @Body() input: MemoryReactionDto,
  ): Promise<MemoryReactionResponseDto[]> {
    return this.memories.react(
      request.trip!,
      user.id,
      memoryId,
      input.emoji ?? null,
    );
  }

  @Patch(':memoryId')
  @ApiOperation({
    summary:
      'Edit description or collection of your own memory (or any as owner)',
  })
  @ApiErrors(400, 401, 403, 404)
  update(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('memoryId') memoryId: string,
    @Body() input: UpdateMemoryDto,
  ): Promise<MemoryResponseDto> {
    return this.memories.update(request.trip!, user.id, memoryId, input);
  }

  @Delete(':memoryId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove your own memory, or any memory as owner' })
  @ApiErrors(401, 403, 404)
  async remove(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('memoryId') memoryId: string,
  ): Promise<void> {
    await this.memories.remove(request.trip!, user.id, memoryId);
  }
}
