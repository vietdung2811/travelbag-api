import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, MaxLength } from 'class-validator';
import { TripRole } from '../../../shared/enums/trip-role.enum';

export class InviteMemberDto {
  @ApiProperty({ example: 'traveler@travelbag.app' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({
    enum: [TripRole.Editor, TripRole.Member],
    default: TripRole.Member,
  })
  @IsOptional()
  @IsEnum(TripRole)
  role?: TripRole;
}
