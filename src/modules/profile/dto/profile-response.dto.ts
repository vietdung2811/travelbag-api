import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ProfileResponseDto {
  @ApiProperty({ example: 'Minh Nguyễn' })
  displayName!: string;

  @ApiProperty({ example: 'traveler@travelbag.app' })
  email!: string;

  @ApiPropertyOptional({ nullable: true })
  bio!: string | null;

  @ApiPropertyOptional({ nullable: true })
  hometown!: string | null;

  @ApiPropertyOptional({ nullable: true })
  birthday!: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatarPhotoId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiPropertyOptional({ nullable: true })
  hometownPlaceId!: string | null;

  @ApiProperty({ example: false })
  hometownRequiresGoogleAttribution!: boolean;
}

export class PublicProfileResponseDto {
  @ApiProperty({ example: '665f1c2b9a1e4b0012345678' })
  userId!: string;

  @ApiProperty({ example: 'Minh Nguyễn' })
  displayName!: string;

  @ApiPropertyOptional({ nullable: true })
  bio!: string | null;

  @ApiPropertyOptional({ nullable: true })
  hometown!: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ example: false })
  isYou!: boolean;

  @ApiProperty({ example: false })
  hometownRequiresGoogleAttribution!: boolean;

  @ApiProperty({ example: false })
  isBlocked!: boolean;
}
