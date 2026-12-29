import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export const MEMORY_SORT_OPTIONS = [
  'newest',
  'oldest',
  'author_asc',
  'author_desc',
  'most_reacted',
  'by_stop',
] as const;

export type MemorySortOption = (typeof MEMORY_SORT_OPTIONS)[number];

export class MemoryPlaceDto {
  @ApiProperty({ example: 'ChIJ123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  providerPlaceId!: string;
}

export class MemoryLocationDto {
  @ApiProperty({ example: 11.9404 })
  @IsNumber()
  latitude!: number;

  @ApiProperty({ example: 108.4583 })
  @IsNumber()
  longitude!: number;

  @ApiPropertyOptional({ nullable: true, example: 25 })
  @IsOptional()
  @IsNumber()
  accuracyMeters?: number | null;
}

export class MemoryRequestDto {
  @ApiProperty({ example: 'memory_lx3k_ab12cd34ef' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  id!: string;

  @ApiProperty({ example: 'checkin' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  kind!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  stopId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  text?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'col_dalat_sunset' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  collectionId?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Hoàng hôn Hồ Xuân Hương' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  collectionTitle?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  photoId?: string | null;

  @ApiPropertyOptional({ type: MemoryPlaceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => MemoryPlaceDto)
  place?: MemoryPlaceDto | null;

  @ApiPropertyOptional({ type: MemoryLocationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => MemoryLocationDto)
  location?: MemoryLocationDto | null;
}

export class MemoryReactionDto {
  @ApiPropertyOptional({ nullable: true, example: '❤️' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  emoji?: string | null;
}

export class MemoryReactorsQueryDto {
  @ApiPropertyOptional({ example: '❤️' })
  @IsOptional()
  @IsString()
  emoji?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;
}

export class MemoriesListQueryDto {
  @ApiPropertyOptional({ enum: MEMORY_SORT_OPTIONS, default: 'newest' })
  @IsOptional()
  @IsIn(MEMORY_SORT_OPTIONS)
  sort?: MemorySortOption;

  @ApiPropertyOptional({ example: 'col_dalat_sunset' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  collectionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  authorId?: string;
}

export class UpdateMemoryDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  collectionId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  collectionTitle?: string | null;
}
