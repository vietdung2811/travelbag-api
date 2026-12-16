import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';
import { MAX_PHOTO_BYTES, SUPPORTED_CONTENT_TYPES } from '../media.constants';
import { MediaStatus } from '../media.schema';

export class CreateMediaUploadDto {
  @ApiProperty({ enum: SUPPORTED_CONTENT_TYPES, example: 'image/jpeg' })
  @IsString()
  @IsIn(SUPPORTED_CONTENT_TYPES)
  contentType!: string;

  @ApiProperty({ example: 248_320, maximum: MAX_PHOTO_BYTES })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PHOTO_BYTES)
  size!: number;
}

export class CompleteMediaUploadDto {
  @ApiProperty({ example: '3f4b1c2d9e8a7b6c5d4e3f2a1b0c9d8e' })
  @IsString()
  @IsNotEmpty()
  uploadId!: string;
}

export class MediaUploadSessionDto {
  @ApiProperty()
  mediaId!: string;

  @ApiProperty()
  uploadId!: string;

  @ApiProperty()
  putUrl!: string;

  @ApiProperty({ example: 'PUT' })
  method!: 'PUT';

  @ApiProperty({ example: { 'Content-Type': 'image/jpeg' } })
  requiredHeaders!: Record<string, string>;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt!: Date;

  @ApiProperty({ example: '/v1/media/abc/status' })
  statusUrl!: string;
}

export class MediaUploadStatusDto {
  @ApiProperty()
  mediaId!: string;

  @ApiProperty({ enum: MediaStatus, enumName: 'MediaStatus' })
  status!: MediaStatus;

  @ApiPropertyOptional({ nullable: true })
  errorCode!: string | null;
}

export class PhotoResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  url!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt!: Date;

  @ApiPropertyOptional({ nullable: true })
  thumbnailUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  feedUrl!: string | null;

  @ApiProperty({ enum: MediaStatus, enumName: 'MediaStatus' })
  processingStatus!: MediaStatus;
}
