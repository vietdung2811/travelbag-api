import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';
import { TripPlaceFieldsDto } from './trip-place-fields.dto';

export class UpdateTripPlaceDto extends PartialType(TripPlaceFieldsDto) {
  @ApiProperty({
    example: 2,
    description: 'Version of the itinerary day the client read',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
