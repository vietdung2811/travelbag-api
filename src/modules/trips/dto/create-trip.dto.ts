import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PlaceProvider } from '../../../shared/enums/place-provider.enum';
import { TripStatus } from '../../../shared/enums/trip-status.enum';
import { TripDayDto } from './trip-day.dto';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class TripDestinationDto {
  @ApiPropertyOptional({
    enum: PlaceProvider,
    enumName: 'PlaceProvider',
    default: PlaceProvider.Google,
  })
  @IsOptional()
  @IsEnum(PlaceProvider)
  provider?: PlaceProvider;

  @ApiProperty({ example: 'ChIJ123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  providerPlaceId!: string;
}

export class CreateTripDto {
  @ApiProperty({ example: 'trip-1700000000' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  id!: string;

  @ApiProperty({ example: 'Đà Lạt 3 ngày' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ example: '2026-12-14' })
  @Matches(DATE_PATTERN, { message: 'startDate must use YYYY-MM-DD' })
  startDate!: string;

  @ApiProperty({ example: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  numberOfDays!: number;

  @ApiProperty({ type: [TripDayDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TripDayDto)
  days!: TripDayDto[];

  @ApiPropertyOptional({ type: [TripDestinationDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TripDestinationDto)
  destinations?: TripDestinationDto[];

  @ApiPropertyOptional({ example: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  requireApproval?: boolean;

  @ApiPropertyOptional({
    nullable: true,
    example: 5000000,
    description: 'Optional trip budget in minor units (VND)',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  @Max(1_000_000_000_000)
  budgetMinor?: number | null;

  @ApiPropertyOptional({ enum: TripStatus, enumName: 'TripStatus' })
  @IsOptional()
  @IsEnum(TripStatus)
  status?: TripStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sourcePostId?: string;

  @Allow()
  destination?: unknown;
}
