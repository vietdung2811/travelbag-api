import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ChangeRequestAction } from '../itinerary-change-request.schema';

export class CreateChangeRequestDto {
  @ApiProperty({
    enum: ChangeRequestAction,
    enumName: 'ChangeRequestAction',
  })
  @IsEnum(ChangeRequestAction)
  action!: ChangeRequestAction;

  @ApiProperty({ type: Object })
  @IsObject()
  payload!: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Quán này gần hơn và đánh giá 4.8 sao' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseVersion!: number;
}

export class VoteChangeRequestDto {
  @ApiPropertyOptional({ enum: ['up', 'down'], nullable: true })
  @IsOptional()
  @IsIn(['up', 'down'])
  value?: 'up' | 'down' | null;
}

export class ReviewChangeRequestDto {
  @ApiPropertyOptional({ example: 'Hợp lý, cả nhóm đều thích!' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewNote?: string;
}

export class ListChangeRequestsQueryDto {
  @ApiPropertyOptional({ enum: ['pending', 'all'], default: 'pending' })
  @IsOptional()
  @IsIn(['pending', 'all'])
  status?: 'pending' | 'all';
}
