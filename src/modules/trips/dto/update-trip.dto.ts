import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { Allow, IsInt, Min } from 'class-validator';
import { CreateTripDto } from './create-trip.dto';

export class UpdateTripDto extends PartialType(CreateTripDto) {
  @ApiProperty({
    example: 3,
    description: 'Version the client read before editing',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @Allow()
  role?: unknown;

  @Allow()
  memberCount?: unknown;

  @Allow()
  version?: unknown;

  @Allow()
  createdAt?: unknown;

  @Allow()
  updatedAt?: unknown;

  @Allow()
  startedAt?: unknown;

  @Allow()
  completedAt?: unknown;
}
