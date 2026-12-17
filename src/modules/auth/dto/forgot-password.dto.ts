import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, MaxLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'traveler@travelbag.app' })
  @IsEmail()
  @MaxLength(254)
  email!: string;
}
