import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { TripPlaceDto } from './trip-place.dto';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class TripDayDto {
  @ApiProperty({ example: 'day-1' })
  @IsString()
  @IsNotEmpty()
  id!: string;

  @ApiProperty({ example: 'trip-1700000000' })
  @Allow()
  tripId?: string;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  dayNumber!: number;

  @ApiProperty({ example: '2026-12-14' })
  @Matches(DATE_PATTERN, { message: 'date must use YYYY-MM-DD' })
  date!: string;

  @ApiProperty({ type: [TripPlaceDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TripPlaceDto)
  places!: TripPlaceDto[];
}
