import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { TripRole } from '../../../shared/enums/trip-role.enum';

export class ChangeMemberRoleDto {
  @ApiProperty({ enum: [TripRole.Editor, TripRole.Member] })
  @IsEnum(TripRole)
  role!: TripRole;
}
