import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { BookingStatus } from '../../../shared/enums/booking-status.enum';
import { BookingType } from '../../../shared/enums/booking-type.enum';
import { BookingVisibility } from '../../../shared/enums/booking-visibility.enum';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MAX_BOOKING_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_BOOKING = 3;
export const SUPPORTED_BOOKING_ATTACHMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedBookingAttachmentType =
  (typeof SUPPORTED_BOOKING_ATTACHMENT_TYPES)[number];

export class CreateBookingDto {
  @ApiPropertyOptional({ example: 'bkg_vn214' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{4,100}$/)
  id?: string;

  @ApiProperty({ enum: BookingType, default: BookingType.Other })
  @IsEnum(BookingType)
  type!: BookingType;

  @ApiPropertyOptional({
    enum: BookingStatus,
    default: BookingStatus.Confirmed,
  })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({
    enum: BookingVisibility,
    default: BookingVisibility.Group,
  })
  @IsOptional()
  @IsEnum(BookingVisibility)
  visibility?: BookingVisibility;

  @ApiProperty({ example: 'Vietnam Airlines VN214 — HAN → SGN' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  title!: string;

  @ApiPropertyOptional({ nullable: true, example: 'Vietnam Airlines' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  providerName?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '8K9P2L' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(64)
  confirmationCode?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-20' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(DATE_PATTERN, { message: 'startDate must use YYYY-MM-DD' })
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '08:30' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(TIME_PATTERN, { message: 'startTime must use HH:mm' })
  startTime?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-22' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(DATE_PATTERN, { message: 'endDate must use YYYY-MM-DD' })
  endDate?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '12:00' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(TIME_PATTERN, { message: 'endTime must use HH:mm' })
  endTime?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Nhà ga T1, Nội Bài' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: 'https://www.vietnamairlines.com',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(1000)
  referenceUrl?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Hành lý ký gửi 23 kg' })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;
}

export class UpdateBookingDto {
  @ApiPropertyOptional({ enum: BookingType })
  @IsOptional()
  @IsEnum(BookingType)
  type?: BookingType;

  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;

  @ApiPropertyOptional({ enum: BookingVisibility })
  @IsOptional()
  @IsEnum(BookingVisibility)
  visibility?: BookingVisibility;

  @ApiPropertyOptional({ example: 'Vietnam Airlines VN214 (đổi giờ)' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  providerName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(64)
  confirmationCode?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(DATE_PATTERN, { message: 'startDate must use YYYY-MM-DD' })
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(TIME_PATTERN, { message: 'startTime must use HH:mm' })
  startTime?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(DATE_PATTERN, { message: 'endDate must use YYYY-MM-DD' })
  endDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(TIME_PATTERN, { message: 'endTime must use HH:mm' })
  endTime?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(200)
  location?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(1000)
  referenceUrl?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(1000)
  note?: string | null;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}

export class InitiateBookingAttachmentDto {
  @ApiProperty({ example: 'boarding-pass-vn214.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({ enum: SUPPORTED_BOOKING_ATTACHMENT_TYPES })
  @IsIn(SUPPORTED_BOOKING_ATTACHMENT_TYPES)
  contentType!: SupportedBookingAttachmentType;

  @ApiProperty({ example: 245760 })
  @IsInt()
  @Min(1)
  @Max(MAX_BOOKING_FILE_BYTES)
  sizeBytes!: number;
}

export class ConfirmBookingAttachmentDto {
  @ApiProperty({ example: 'att_abc123' })
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-zA-Z0-9_-]{4,80}$/)
  attachmentId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  key!: string;

  @ApiProperty({ example: 'boarding-pass-vn214.pdf' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fileName!: string;

  @ApiProperty({ enum: SUPPORTED_BOOKING_ATTACHMENT_TYPES })
  @IsIn(SUPPORTED_BOOKING_ATTACHMENT_TYPES)
  contentType!: SupportedBookingAttachmentType;

  @ApiProperty({ example: 245760 })
  @IsInt()
  @Min(1)
  @Max(MAX_BOOKING_FILE_BYTES)
  sizeBytes!: number;
}

export class BookingAttachmentResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  fileName!: string;

  @ApiProperty()
  contentType!: string;

  @ApiProperty()
  sizeBytes!: number;

  @ApiProperty()
  encrypted!: boolean;

  @ApiProperty()
  uploadedBy!: string;

  @ApiProperty()
  uploadedAt!: string;
}

export class BookingResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  tripId!: string;

  @ApiProperty({ enum: BookingType })
  type!: BookingType;

  @ApiProperty({ enum: BookingStatus })
  status!: BookingStatus;

  @ApiProperty({ enum: BookingVisibility })
  visibility!: BookingVisibility;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional({ nullable: true })
  providerName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  confirmationCode!: string | null;

  @ApiPropertyOptional({ nullable: true })
  startDate!: string | null;

  @ApiPropertyOptional({ nullable: true })
  startTime!: string | null;

  @ApiPropertyOptional({ nullable: true })
  endDate!: string | null;

  @ApiPropertyOptional({ nullable: true })
  endTime!: string | null;

  @ApiPropertyOptional({ nullable: true })
  location!: string | null;

  @ApiPropertyOptional({ nullable: true })
  referenceUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  note!: string | null;

  @ApiProperty({ type: [BookingAttachmentResponseDto] })
  attachments!: BookingAttachmentResponseDto[];

  @ApiProperty()
  version!: number;

  @ApiProperty()
  createdBy!: string;

  @ApiProperty()
  createdByName!: string;

  @ApiProperty()
  canEdit!: boolean;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class BookingAttachmentUploadResponseDto {
  @ApiProperty()
  attachmentId!: string;

  @ApiProperty()
  key!: string;

  @ApiProperty()
  uploadUrl!: string;

  @ApiProperty()
  expiresAt!: string;
}

export class BookingAttachmentUrlResponseDto {
  @ApiProperty()
  url!: string;

  @ApiProperty()
  fileName!: string;

  @ApiProperty()
  contentType!: string;

  @ApiProperty()
  expiresAt!: string;
}
