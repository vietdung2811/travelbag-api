import { ApiProperty } from '@nestjs/swagger';

export class AuthUserDto {
  @ApiProperty({ example: '665f1c2b9a1e4b0012345678' })
  id!: string;

  @ApiProperty({ example: 'traveler@travelbag.app' })
  email!: string;
}

export class AuthResponseDto {
  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty({
    description: 'JWT to send as `Authorization: Bearer <token>`',
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  })
  accessToken!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  accessTokenExpiresAt!: Date;
}

export class GoogleConfigDto {
  @ApiProperty({ example: false })
  enabled!: boolean;
}

export class ForgotPasswordResponseDto {
  @ApiProperty({ example: true })
  accepted!: boolean;
}

export class ResetPasswordResponseDto {
  @ApiProperty({ example: true })
  updated!: boolean;
}
