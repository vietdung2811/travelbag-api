import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'traveler@travelbag.app' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'matkhau123' })
  @IsString()
  @MaxLength(72)
  password!: string;
}
