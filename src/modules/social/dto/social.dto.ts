import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export class FeedQueryDto {
  @ApiPropertyOptional({
    enum: ['recent', 'saved', 'mine'],
    default: 'recent',
  })
  @IsOptional()
  @IsString()
  filter?: string;

  @ApiPropertyOptional({
    description: 'ObjectId cursor from previous page nextCursor',
  })
  @IsOptional()
  @IsString()
  cursor?: string;
}

export class ProfilePostsQueryDto {
  @ApiPropertyOptional({
    description: 'ObjectId cursor from previous page nextCursor',
  })
  @IsOptional()
  @IsString()
  cursor?: string;
}

export class PublishPostDto {
  @ApiProperty({ example: 'post-dalat-2026-01' })
  @IsString()
  id!: string;

  @ApiProperty({ example: 'seed-trip' })
  @IsString()
  tripId!: string;

  @ApiProperty({ example: 'Three misty days in Da Lat.' })
  @IsString()
  caption!: string;

  @ApiProperty({ type: [String], example: ['memory-photo-1'] })
  @IsArray()
  @IsString({ each: true })
  memoryIds!: string[];
}

export class ReactionDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  active!: boolean;
}

export class CommentDto {
  @ApiProperty({ example: 'comment-2026-01' })
  @IsString()
  id!: string;

  @ApiProperty({ example: 'Great itinerary!' })
  @IsString()
  text!: string;
}

export class EditCaptionDto {
  @ApiProperty({ example: 'Updated Da Lat recap.' })
  @IsString()
  caption!: string;

  @ApiProperty({ example: 1 })
  @IsInt()
  expectedVersion!: number;
}

export class FeedPostBatchDto {
  @ApiProperty({ type: [String], example: ['post-dalat-2026-01'] })
  @IsArray()
  @IsString({ each: true })
  postIds!: string[];
}

export class ReportPostDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsString()
  id!: string;

  @ApiProperty({
    enum: ['spam', 'harassment', 'hate', 'violence', 'misinformation', 'other'],
    example: 'spam',
  })
  @IsString()
  reason!: string;
}

export class BehaviorTelemetryItemDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  @IsOptional()
  @IsString()
  eventId?: string;

  @ApiProperty({
    enum: ['post_impression', 'post_open', 'post_dwell'],
    example: 'post_impression',
  })
  @IsOptional()
  @IsString()
  type?: string;

  @ApiProperty({ example: 'post-dalat-2026-01' })
  @IsOptional()
  @IsString()
  postId?: string;

  @ApiProperty({ example: '2026-12-15T12:00:00.000Z' })
  @IsOptional()
  @IsString()
  occurredAt?: string;

  @ApiProperty({ enum: ['recent', 'saved', 'mine'], example: 'recent' })
  @IsOptional()
  @IsString()
  filter?: string;

  @ApiPropertyOptional({ nullable: true, example: 0 })
  @IsOptional()
  @IsInt()
  position?: number | null;

  @ApiPropertyOptional({ nullable: true, example: 3500 })
  @IsOptional()
  @IsNumber()
  durationMs?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  recommendationRequestId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  impressionId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  rankingVersion?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  surface?: string | null;
}

export class BatchBehaviorEventsDto {
  @ApiProperty({ type: [BehaviorTelemetryItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BehaviorTelemetryItemDto)
  events?: BehaviorTelemetryItemDto[];
}
