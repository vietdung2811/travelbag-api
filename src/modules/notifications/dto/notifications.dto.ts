import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { NotificationKind } from '../notification.schema';

export class NotificationsQueryDto {
  @ApiPropertyOptional({ example: '665f1c2b9a1e4b0012345678' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;
}

export class RegisterPushDeviceDto {
  @ApiPropertyOptional({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  token?: string;

  @ApiPropertyOptional({ example: 'android' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  platform?: string;

  @ApiPropertyOptional({ example: 'device-1' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  deviceId?: string;
}

export class UnregisterPushDeviceDto {
  @ApiPropertyOptional({ example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]' })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  token?: string;

  @ApiPropertyOptional({ example: 'device-1' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  deviceId?: string;
}

export class NotificationItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: NotificationKind })
  kind!: NotificationKind;

  @ApiPropertyOptional({ nullable: true })
  actorName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  title!: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  isRead!: boolean;

  @ApiPropertyOptional({ nullable: true })
  postId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  tripId!: string | null;

  @ApiProperty()
  available!: boolean;

  @ApiProperty()
  message!: string;
}

export class NotificationsPageDto {
  @ApiProperty({ type: [NotificationItemDto] })
  items!: NotificationItemDto[];

  @ApiPropertyOptional({ nullable: true })
  nextCursor!: string | null;

  @ApiProperty()
  unreadCount!: number;
}

export class UnreadCountDto {
  @ApiProperty()
  unreadCount!: number;
}

export class MarkReadResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  isRead!: boolean;
}

export class MarkAllReadResponseDto {
  @ApiProperty()
  updatedCount!: number;

  @ApiProperty()
  unreadCount!: number;
}
