import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PlaceActivity } from '../../../shared/enums/place-activity.enum';
import { PlaceProvider } from '../../../shared/enums/place-provider.enum';

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const TIME_OR_EMPTY_PATTERN = /^$|^([01]\d|2[0-3]):[0-5]\d$/;

export class TripPlaceFieldsDto {
  @ApiPropertyOptional({ example: 'stop-1' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  id?: string;

  @ApiPropertyOptional({ example: 'day-1' })
  @Allow()
  dayId?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional({ example: 'Quán bún bò' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ enum: PlaceProvider, enumName: 'PlaceProvider' })
  @IsOptional()
  @IsEnum(PlaceProvider)
  provider?: PlaceProvider;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  providerPlaceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  placeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  longitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  photo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  mediaId?: string;

  @ApiPropertyOptional({ example: '09:30' })
  @IsOptional()
  @Matches(TIME_OR_EMPTY_PATTERN, {
    message: 'startTime must use HH:mm or be empty to clear',
  })
  startTime?: string;

  @ApiPropertyOptional({ example: '11:00' })
  @IsOptional()
  @Matches(TIME_OR_EMPTY_PATTERN, {
    message: 'endTime must use HH:mm or be empty to clear',
  })
  endTime?: string;

  @ApiPropertyOptional({ enum: PlaceActivity, enumName: 'PlaceActivity' })
  @IsOptional()
  @IsEnum(PlaceActivity)
  activity?: PlaceActivity;

  @Allow()
  createdAt?: string;

  @Allow()
  updatedAt?: string;

  @Allow()
  suggestedActivity?: string;
}
