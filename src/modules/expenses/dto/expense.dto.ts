import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ExpenseCategory } from '../../../shared/enums/expense-category.enum';
import { ExpenseSplitType } from '../../../shared/enums/expense-split-type.enum';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_AMOUNT_MINOR = 1_000_000_000_000;

export class ExpenseSplitInputDto {
  @ApiProperty({ example: '665f1c2b9a1e4b0000001001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  userId!: string;

  @ApiPropertyOptional({ example: 150000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_AMOUNT_MINOR)
  amountMinor?: number;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000)
  share?: number;
}

export class CreateExpenseDto {
  @ApiPropertyOptional({ example: 'exp_dinner_1' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{4,100}$/)
  id?: string;

  @ApiProperty({ example: 'Ăn tối lẩu gà lá é' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @ApiProperty({ example: 450000 })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_MINOR)
  amountMinor!: number;

  @ApiPropertyOptional({ example: 'VND', default: 'VND' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @ApiPropertyOptional({
    enum: ExpenseCategory,
    default: ExpenseCategory.Other,
  })
  @IsOptional()
  @IsEnum(ExpenseCategory)
  category?: ExpenseCategory;

  @ApiProperty({ example: '665f1c2b9a1e4b0000001001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  paidBy!: string;

  @ApiProperty({ enum: ExpenseSplitType })
  @IsEnum(ExpenseSplitType)
  splitType!: ExpenseSplitType;

  @ApiProperty({ type: [ExpenseSplitInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExpenseSplitInputDto)
  splits!: ExpenseSplitInputDto[];

  @ApiProperty({ example: '2026-12-18' })
  @Matches(DATE_PATTERN, { message: 'expenseDate must use YYYY-MM-DD' })
  expenseDate!: string;

  @ApiPropertyOptional({ nullable: true, example: 'Quán Tao Ngộ' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class UpdateExpenseDto {
  @ApiPropertyOptional({ example: 'Ăn tối lẩu gà lá é (cập nhật)' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ example: 480000 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_MINOR)
  amountMinor?: number;

  @ApiPropertyOptional({ enum: ExpenseCategory })
  @IsOptional()
  @IsEnum(ExpenseCategory)
  category?: ExpenseCategory;

  @ApiPropertyOptional({ example: '665f1c2b9a1e4b0000001001' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  paidBy?: string;

  @ApiPropertyOptional({ enum: ExpenseSplitType })
  @IsOptional()
  @IsEnum(ExpenseSplitType)
  splitType?: ExpenseSplitType;

  @ApiPropertyOptional({ type: [ExpenseSplitInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExpenseSplitInputDto)
  splits?: ExpenseSplitInputDto[];

  @ApiPropertyOptional({ example: '2026-12-18' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'expenseDate must use YYYY-MM-DD' })
  expenseDate?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}

export class CreateSettlementDto {
  @ApiPropertyOptional({ example: 'settle_1' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{4,100}$/)
  id?: string;

  @ApiProperty({ example: '665f1c2b9a1e4b0000001003' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fromUserId!: string;

  @ApiProperty({ example: '665f1c2b9a1e4b0000001001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  toUserId!: string;

  @ApiProperty({ example: 150000 })
  @IsInt()
  @Min(1)
  @Max(MAX_AMOUNT_MINOR)
  amountMinor!: number;

  @ApiPropertyOptional({ nullable: true, example: 'Chuyển khoản Vietcombank' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string | null;

  @ApiPropertyOptional({ example: '2026-12-18T12:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  settledAt?: string;
}

export class ExpenseSplitResponseDto {
  @ApiProperty()
  userId!: string;

  @ApiProperty()
  userName!: string;

  @ApiProperty()
  amountMinor!: number;

  @ApiPropertyOptional({ nullable: true })
  share!: number | null;
}

export class ExpenseResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  tripId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  amountMinor!: number;

  @ApiProperty()
  currency!: string;

  @ApiProperty({ enum: ExpenseCategory })
  category!: ExpenseCategory;

  @ApiProperty()
  paidBy!: string;

  @ApiProperty()
  paidByName!: string;

  @ApiProperty({ enum: ExpenseSplitType })
  splitType!: ExpenseSplitType;

  @ApiProperty({ type: [ExpenseSplitResponseDto] })
  splits!: ExpenseSplitResponseDto[];

  @ApiProperty()
  expenseDate!: string;

  @ApiPropertyOptional({ nullable: true })
  note!: string | null;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  createdBy!: string;

  @ApiProperty()
  canEdit!: boolean;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class SettlementResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  tripId!: string;

  @ApiProperty()
  fromUserId!: string;

  @ApiProperty()
  fromUserName!: string;

  @ApiProperty()
  toUserId!: string;

  @ApiProperty()
  toUserName!: string;

  @ApiProperty()
  amountMinor!: number;

  @ApiProperty()
  currency!: string;

  @ApiPropertyOptional({ nullable: true })
  note!: string | null;

  @ApiProperty()
  settledAt!: string;

  @ApiProperty()
  createdBy!: string;

  @ApiProperty()
  canDelete!: boolean;

  @ApiProperty()
  createdAt!: string;
}

export class TripExpensesListResponseDto {
  @ApiProperty({ type: [ExpenseResponseDto] })
  expenses!: ExpenseResponseDto[];

  @ApiProperty({ type: [SettlementResponseDto] })
  settlements!: SettlementResponseDto[];
}

export class MemberBalanceDto {
  @ApiProperty()
  userId!: string;

  @ApiProperty()
  userName!: string;

  @ApiProperty()
  paidMinor!: number;

  @ApiProperty()
  owedMinor!: number;

  @ApiProperty()
  settledOutMinor!: number;

  @ApiProperty()
  settledInMinor!: number;

  @ApiProperty()
  netMinor!: number;
}

export class SuggestedTransferDto {
  @ApiProperty()
  fromUserId!: string;

  @ApiProperty()
  fromUserName!: string;

  @ApiProperty()
  toUserId!: string;

  @ApiProperty()
  toUserName!: string;

  @ApiProperty()
  amountMinor!: number;
}

export class CategoryBreakdownDto {
  @ApiProperty({ enum: ExpenseCategory })
  category!: ExpenseCategory;

  @ApiProperty()
  amountMinor!: number;

  @ApiProperty()
  count!: number;

  @ApiProperty({
    description: 'Share of total spending in percent (0–100, 1 decimal)',
  })
  percentage!: number;
}

export class ExpenseSummaryResponseDto {
  @ApiProperty()
  currency!: string;

  @ApiProperty()
  totalSpentMinor!: number;

  @ApiPropertyOptional({ nullable: true })
  budgetMinor!: number | null;

  @ApiProperty()
  expenseCount!: number;

  @ApiProperty()
  settlementCount!: number;

  @ApiProperty({ enum: ['dp-bitmask', 'greedy'] })
  algorithm!: 'dp-bitmask' | 'greedy';

  @ApiProperty({ type: [CategoryBreakdownDto] })
  categoryBreakdown!: CategoryBreakdownDto[];

  @ApiProperty({ type: [MemberBalanceDto] })
  balances!: MemberBalanceDto[];

  @ApiProperty({ type: [SuggestedTransferDto] })
  transfers!: SuggestedTransferDto[];
}
