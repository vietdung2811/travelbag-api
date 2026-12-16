import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SearchFriendsDto {
  @ApiPropertyOptional({ example: 'friend@travelbag.app' })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string;
}

export class FriendRevisionDto {
  @ApiProperty({ example: '9f86d081884c7d659a2feaa0c55ad015' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  revision!: string;
}
