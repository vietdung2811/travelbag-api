import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import { PhotoResponseDto } from '../media/dto/media.dto';
import {
  CommentDto,
  EditCaptionDto,
  FeedPostBatchDto,
  FeedQueryDto,
  PublishPostDto,
  ReactionDto,
} from './dto/social.dto';
import {
  FeedPostBatchResponseDto,
  FeedResponseDto,
  PostAuthorResponseDto,
  PostResponseDto,
} from './dto/social-response.dto';
import { SocialService } from './social.service';

@ApiTags('social')
@ApiBearerAuth()
@Controller('social/posts')
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get()
  @ApiOperation({ summary: 'Browse recent, saved or own published trip posts' })
  @ApiOkResponse({ type: FeedResponseDto })
  @ApiErrors(400, 401)
  feed(
    @CurrentUser() user: AuthUser,
    @Query() query: FeedQueryDto,
  ): Promise<FeedResponseDto> {
    return this.social.feed(user.id, query.filter ?? 'recent', query.cursor);
  }

  @Post('batch')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hydrate up to 100 feed posts by ID in order' })
  @ApiOkResponse({ type: FeedPostBatchResponseDto })
  @ApiErrors(400, 401)
  async batch(
    @CurrentUser() user: AuthUser,
    @Body() input: FeedPostBatchDto,
  ): Promise<FeedPostBatchResponseDto> {
    return { items: await this.social.getFeedPosts(user.id, input.postIds) };
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Read full post detail including comments and photos',
  })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(401, 404)
  get(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<PostResponseDto> {
    return this.social.get(user.id, id);
  }

  @Get(':id/author')
  @ApiOperation({
    summary: 'Current author display name and avatar for a post',
  })
  @ApiOkResponse({ type: PostAuthorResponseDto })
  @ApiErrors(401, 404)
  author(@Param('id') id: string): Promise<PostAuthorResponseDto> {
    return this.social.author(id);
  }

  @Post()
  @HttpCode(200)
  @RateLimit('trip-sharing')
  @ApiOperation({
    summary: 'Publish a trip recap from selected album memories',
  })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  publish(
    @CurrentUser() user: AuthUser,
    @Body() input: PublishPostDto,
  ): Promise<PostResponseDto> {
    return this.social.publish(user.id, input);
  }

  @Put(':id/like')
  @RateLimit('trip-sharing')
  @ApiOperation({ summary: 'Like or unlike a published post' })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(400, 401, 404, 409, 429)
  like(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() input: ReactionDto,
  ): Promise<PostResponseDto> {
    return this.social.react(user.id, id, 'like', input.active);
  }

  @Put(':id/save')
  @RateLimit('trip-sharing')
  @ApiOperation({ summary: 'Save or unsave a published post itinerary' })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(400, 401, 404, 409, 429)
  save(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() input: ReactionDto,
  ): Promise<PostResponseDto> {
    return this.social.react(user.id, id, 'save', input.active);
  }

  @Post(':id/comments')
  @HttpCode(200)
  @RateLimit('trip-sharing')
  @ApiOperation({ summary: 'Add an idempotent comment on a post' })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(400, 401, 404, 409, 429)
  comment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() input: CommentDto,
  ): Promise<PostResponseDto> {
    return this.social.comment(user.id, id, input);
  }

  @Delete(':id/comments/:commentId')
  @HttpCode(200)
  @RateLimit('trip-sharing')
  @ApiOperation({
    summary: 'Remove your own comment, or any comment as post author',
  })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(401, 403, 404, 409, 429)
  deleteComment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('commentId') commentId: string,
  ): Promise<PostResponseDto> {
    return this.social.deleteComment(user.id, id, commentId);
  }

  @Patch(':id')
  @RateLimit('trip-sharing')
  @ApiOperation({ summary: 'Edit post caption with optimistic locking' })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  edit(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() input: EditCaptionDto,
  ): Promise<PostResponseDto> {
    return this.social.edit(user.id, id, input);
  }

  @Delete(':id')
  @HttpCode(204)
  @RateLimit('trip-sharing')
  @ApiOperation({ summary: 'Unpublish a post as its author' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409, 429)
  async unpublish(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.social.unpublish(user.id, id);
  }

  @Get(':id/photos/:index')
  @ApiOperation({
    summary: 'Signed URLs for a photo attached to a published post',
  })
  @ApiOkResponse({ type: PhotoResponseDto })
  @ApiErrors(400, 401, 404, 409)
  photo(
    @Param('id') id: string,
    @Param('index', ParseIntPipe) index: number,
  ): Promise<PhotoResponseDto> {
    return this.social.photo(id, index);
  }
}
