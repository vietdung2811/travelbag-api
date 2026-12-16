import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import {
  CompleteMediaUploadDto,
  CreateMediaUploadDto,
  MediaUploadSessionDto,
  MediaUploadStatusDto,
  PhotoResponseDto,
} from './dto/media.dto';
import { MediaService } from './media.service';

@ApiTags('media')
@ApiBearerAuth()
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('uploads')
  @HttpCode(201)
  @RateLimit('photo-upload')
  @ApiOperation({
    summary: 'Create a presigned upload session for a JPEG, PNG or WebP photo',
  })
  @ApiCreatedResponse({ type: MediaUploadSessionDto })
  @ApiErrors(400, 401, 429, 503)
  create(
    @CurrentUser() user: AuthUser,
    @Body() input: CreateMediaUploadDto,
  ): Promise<MediaUploadSessionDto> {
    return this.media.create(user.id, input);
  }

  @Post('uploads/:mediaId/complete')
  @HttpCode(200)
  @RateLimit('photo-upload')
  @ApiOperation({
    summary: 'Confirm the stored object and queue photo processing',
  })
  @ApiOkResponse({ type: MediaUploadStatusDto })
  @ApiErrors(400, 401, 404, 409, 410, 429, 503)
  complete(
    @CurrentUser() user: AuthUser,
    @Param('mediaId') mediaId: string,
    @Body() input: CompleteMediaUploadDto,
  ): Promise<MediaUploadStatusDto> {
    return this.media.complete(user.id, mediaId, input.uploadId);
  }

  @Get(':mediaId/status')
  @ApiOperation({ summary: 'Poll the upload and processing status' })
  @ApiOkResponse({ type: MediaUploadStatusDto })
  @ApiErrors(401, 404)
  status(
    @CurrentUser() user: AuthUser,
    @Param('mediaId') mediaId: string,
  ): Promise<MediaUploadStatusDto> {
    return this.media.status(user.id, mediaId);
  }

  @Get(':mediaId')
  @ApiOperation({
    summary: 'Signed URLs for a ready photo owned by the caller',
  })
  @ApiOkResponse({ type: PhotoResponseDto })
  @ApiErrors(401, 404, 409, 410)
  read(
    @CurrentUser() user: AuthUser,
    @Param('mediaId') mediaId: string,
  ): Promise<PhotoResponseDto> {
    return this.media.read(user.id, mediaId);
  }

  @Delete(':mediaId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a photo and its variants' })
  @ApiNoContentResponse()
  @ApiErrors(401, 404)
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('mediaId') mediaId: string,
  ): Promise<void> {
    await this.media.remove(user.id, mediaId);
  }
}
