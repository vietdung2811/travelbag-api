import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
} from 'class-validator';
import { ChecklistCategory } from '../../../shared/enums/checklist-category.enum';

export class CreateChecklistItemDto {
  @ApiPropertyOptional({ example: 'chk_passport_1' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{4,100}$/)
  id?: string;

  @ApiProperty({ example: 'Hộ chiếu & CCCD' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({
    enum: ChecklistCategory,
    default: ChecklistCategory.Other,
  })
  @IsOptional()
  @IsEnum(ChecklistCategory)
  category?: ChecklistCategory;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  quantity?: number;

  @ApiPropertyOptional({ nullable: true, example: '665f1c2b9a1e4b0000001003' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  assigneeId?: string | null;
}

export class UpdateChecklistItemDto {
  @ApiPropertyOptional({ example: 'Hộ chiếu bản gốc' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ enum: ChecklistCategory })
  @IsOptional()
  @IsEnum(ChecklistCategory)
  category?: ChecklistCategory;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  quantity?: number;

  @ApiPropertyOptional({ nullable: true, example: '665f1c2b9a1e4b0000001003' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  assigneeId?: string | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  checked?: boolean;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}

export class ChecklistItemResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  tripId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: ChecklistCategory })
  category!: ChecklistCategory;

  @ApiProperty()
  quantity!: number;

  @ApiPropertyOptional({ nullable: true })
  assigneeId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  assigneeName!: string | null;

  @ApiProperty()
  checked!: boolean;

  @ApiPropertyOptional({ nullable: true })
  checkedBy!: string | null;

  @ApiPropertyOptional({ nullable: true })
  checkedByName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  checkedAt!: string | null;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  createdBy!: string;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class ChecklistSummaryResponseDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  checked!: number;

  @ApiProperty()
  assignedToMe!: number;

  @ApiProperty()
  uncheckedAssignedToMe!: number;
}

export class ChecklistListResponseDto {
  @ApiProperty({ type: [ChecklistItemResponseDto] })
  items!: ChecklistItemResponseDto[];

  @ApiProperty({ type: ChecklistSummaryResponseDto })
  summary!: ChecklistSummaryResponseDto;
}
