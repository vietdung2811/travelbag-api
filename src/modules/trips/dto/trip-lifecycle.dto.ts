import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Matches, Min } from 'class-validator';

export class TripLifecycleDto {
  @ApiProperty({ example: 3 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @ApiPropertyOptional({
    example: '2026-12-14',
    description: 'Client calendar date, used when shiftToToday is set',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'today must use YYYY-MM-DD' })
  today?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Move day 1 to today when the trip starts late',
  })
  @IsOptional()
  @IsBoolean()
  shiftToToday?: boolean;
}
