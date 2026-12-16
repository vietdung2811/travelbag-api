import { ApiProperty } from '@nestjs/swagger';

export class FriendTripInvitationResponseDto {
  @ApiProperty({ example: 'a3f1…' })
  id!: string;

  @ApiProperty({ example: 'seed-trip' })
  tripId!: string;

  @ApiProperty({ example: 'Đà Lạt 3 ngày' })
  tripName!: string;

  @ApiProperty({ example: 'Owner' })
  organizer!: string;

  @ApiProperty({ example: '2026-12-14' })
  startDate!: string;

  @ApiProperty({ example: 3 })
  numberOfDays!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  expiresAt!: Date;
}

export class JoinedTripResponseDto {
  @ApiProperty({ example: 'seed-trip' })
  tripId!: string;
}
