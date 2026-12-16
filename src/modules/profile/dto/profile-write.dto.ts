import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class HometownSelectionDto {
  @ApiPropertyOptional({ nullable: true, example: 'ChIJ123' })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  providerPlaceId?: string | null;
}

export class ProfileWriteDto {
  @ApiPropertyOptional({ example: 'Minh Nguyễn' })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  displayName?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Đi để trở về' })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  bio?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Đà Lạt' })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  hometown?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '1999-08-20' })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  birthday?: string | null;

  @ApiPropertyOptional({ nullable: true, example: null })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  avatarPhotoId?: string | null;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  expectedVersion?: number;

  @ApiPropertyOptional({ type: HometownSelectionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => HometownSelectionDto)
  hometownSelection?: HometownSelectionDto;
}
