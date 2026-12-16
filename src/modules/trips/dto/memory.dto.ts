import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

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
