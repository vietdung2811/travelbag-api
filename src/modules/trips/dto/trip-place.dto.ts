import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';
import { TripPlaceFieldsDto } from './trip-place-fields.dto';

export class TripPlaceDto extends TripPlaceFieldsDto {
  @ApiProperty({ example: 'stop-1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  declare id: string;

  @ApiProperty({ example: 0 })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  declare position: number;
}
