import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsInt, IsString, Min } from 'class-validator';

export class ReorderPlacesDto {
  @ApiProperty({
    example: ['stop-2', 'stop-1', 'stop-3'],
    description: 'Every stop of the day, in the new order',
  })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  placeIds!: string[];

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}
