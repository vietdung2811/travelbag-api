import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'traveler@travelbag.app' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'matkhau123' })
  @IsString()
  @MinLength(6)
  @MaxLength(72)
  password!: string;
}
