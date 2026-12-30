import { ApiProperty } from '@nestjs/swagger';
import { PlaceActivity } from '../../../shared/enums/place-activity.enum';
import { PlaceProvider } from '../../../shared/enums/place-provider.enum';
import { TripRole } from '../../../shared/enums/trip-role.enum';
import { TripStatus } from '../../../shared/enums/trip-status.enum';

const nullableString = { type: String, nullable: true } as const;
const nullableNumber = { type: Number, nullable: true } as const;
const nullableDate = {
  type: String,
  format: 'date-time',
  nullable: true,
} as const;

export class TripPlaceResponseDto {
  @ApiProperty({ example: 'stop-1' }) id!: string;
  @ApiProperty({ example: 'day-1' }) dayId!: string;
  @ApiProperty({ example: 0 }) position!: number;
  @ApiProperty({ ...nullableString, example: 'Quán bún bò' })
  name!: string | null;
  @ApiProperty(nullableString) note!: string | null;
  @ApiProperty({ enum: PlaceProvider, enumName: 'PlaceProvider' })
  provider!: PlaceProvider;
  @ApiProperty(nullableString) providerPlaceId!: string | null;
  @ApiProperty(nullableString) placeId!: string | null;
  @ApiProperty(nullableString) address!: string | null;
  @ApiProperty(nullableNumber) latitude!: number | null;
  @ApiProperty(nullableNumber) longitude!: number | null;
  @ApiProperty(nullableString) photo!: string | null;
  @ApiProperty({ ...nullableString, example: '09:30' })
  startTime!: string | null;
  @ApiProperty({ ...nullableString, example: '11:00' })
  endTime!: string | null;
  @ApiProperty({
    enum: PlaceActivity,
    enumName: 'PlaceActivity',
    nullable: true,
  })
  activity!: PlaceActivity | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

export class TripDayResponseDto {
  @ApiProperty({ example: 'day-1' }) id!: string;
  @ApiProperty({ example: 'trip-1700000000' }) tripId!: string;
  @ApiProperty({ example: 1 }) dayNumber!: number;
  @ApiProperty({ example: '2026-12-14' }) date!: string;
  @ApiProperty({
    example: 1,
    description: 'Version of this itinerary day',
  })
  version!: number;
  @ApiProperty({ type: [TripPlaceResponseDto] })
  places!: TripPlaceResponseDto[];
}

export class TripDestinationResponseDto {
  @ApiProperty({ enum: PlaceProvider, enumName: 'PlaceProvider' })
  provider!: PlaceProvider;
  @ApiProperty({ example: 'ChIJ123' }) providerPlaceId!: string;
  @ApiProperty(nullableString) placeId!: string | null;
}

export class TripResponseDto {
  @ApiProperty({ example: 'trip-1700000000' }) id!: string;
  @ApiProperty({ example: 'Đà Lạt 3 ngày' }) name!: string;
  @ApiProperty({ example: '2026-12-14' }) startDate!: string;
  @ApiProperty({ example: 3 }) numberOfDays!: number;
  @ApiProperty({ type: [TripDayResponseDto] }) days!: TripDayResponseDto[];
  @ApiProperty({ enum: TripStatus, enumName: 'TripStatus' })
  status!: TripStatus;
  @ApiProperty({
    example: 1,
    description: 'Optimistic-lock version; also sent as the ETag header',
  })
  version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({
    enum: TripRole,
    enumName: 'TripRole',
    description: "The caller's role in this trip",
  })
  role!: TripRole;
  @ApiProperty({ example: 1, description: 'Owner plus members' })
  memberCount!: number;
  @ApiProperty({ type: [TripDestinationResponseDto] })
  destinations!: TripDestinationResponseDto[];
  @ApiProperty(nullableString) note!: string | null;
  @ApiProperty(nullableNumber) budgetMinor!: number | null;
  @ApiProperty(nullableDate) startedAt!: Date | null;
  @ApiProperty(nullableDate) completedAt!: Date | null;
}

export class TripSummaryDto {
  @ApiProperty({ example: 'trip-1700000000' }) id!: string;
  @ApiProperty({ example: 'Đà Lạt 3 ngày' }) name!: string;
  @ApiProperty({ example: '2026-12-14' }) startDate!: string;
  @ApiProperty({ example: 3 }) numberOfDays!: number;
  @ApiProperty({ enum: TripStatus, enumName: 'TripStatus' })
  status!: TripStatus;
  @ApiProperty({ enum: TripRole, enumName: 'TripRole' }) role!: TripRole;
  @ApiProperty({ example: 1 }) memberCount!: number;
  @ApiProperty({ example: 5, description: 'Total places across all days' })
  stopCount!: number;
  @ApiProperty({
    type: [String],
    example: ['Quán bún bò', 'Hồ Xuân Hương'],
    description: 'Up to three place names',
  })
  previewPlaceNames!: string[];
  @ApiProperty({
    description: 'True if any place comes from Google (attribution required)',
  })
  previewHasGoogleAttribution!: boolean;
  @ApiProperty({
    ...nullableString,
    description:
      'Presigned URL of the latest processed photo in this trip album, if any',
  })
  coverPhotoUrl!: string | null;
  @ApiProperty(nullableDate) startedAt!: Date | null;
  @ApiProperty(nullableDate) completedAt!: Date | null;
}

export class TripMemberDto {
  @ApiProperty({ example: '665f1c2b9a1e4b0012345678' }) userId!: string;
  @ApiProperty({ example: 'Owner' }) name!: string;
  @ApiProperty({ enum: TripRole, enumName: 'TripRole' }) role!: TripRole;
  @ApiProperty({ example: true }) isYou!: boolean;
}

export class TripMembersResponseDto {
  @ApiProperty({ type: [TripMemberDto] }) members!: TripMemberDto[];
  @ApiProperty(nullableDate) invitationExpiresAt!: Date | null;
}

export class TripInvitationResponseDto {
  @ApiProperty({ example: 'a'.repeat(64) }) token!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}

export class TripInvitationPreviewDto {
  @ApiProperty({ example: 'Đà Lạt 3 ngày' }) name!: string;
  @ApiProperty({ example: '2026-12-14' }) startDate!: string;
  @ApiProperty({ example: 3 }) numberOfDays!: number;
  @ApiProperty({ example: 'Owner' }) organizer!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
}

export class JoinedTripDto {
  @ApiProperty({ example: 'trip-1700000000' }) tripId!: string;
}
