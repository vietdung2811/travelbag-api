import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class RemoveTripPlaceDto {
  @ApiProperty({
    example: 2,
    description: 'Version of the itinerary day the client read',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
