import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MemoryKind } from '../../../shared/enums/memory-kind.enum';

export class MemoryReactionResponseDto {
  @ApiProperty({ example: '❤️' })
  emoji!: string;

  @ApiProperty({ example: 2 })
  count!: number;

  @ApiProperty({ example: false })
  isYou!: boolean;
}

export class MemoryResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  tripId!: string;

  @ApiProperty()
  authorId!: string;

  @ApiProperty({ example: 'Minh' })
  authorName!: string;

  @ApiProperty({ example: false })
  isYou!: boolean;

  @ApiProperty({ example: false })
  canEdit!: boolean;

  @ApiProperty({ example: false })
  canDelete!: boolean;

  @ApiProperty({ enum: MemoryKind, enumName: 'MemoryKind' })
  kind!: MemoryKind;

  @ApiPropertyOptional({ nullable: true })
  stopId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  stopName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  dayDate!: string | null;

  @ApiPropertyOptional({ nullable: true })
  text!: string | null;

  @ApiPropertyOptional({ nullable: true })
  collectionId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  collectionTitle!: string | null;

  @ApiProperty({ example: false })
  hasPhoto!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ example: false })
  googlePlace!: boolean;

  @ApiProperty({ type: [MemoryReactionResponseDto] })
  reactions!: MemoryReactionResponseDto[];

  @ApiPropertyOptional({ nullable: true })
  authorAvatarUrl!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  authorAvatarExpiresAt!: Date | null;

  @ApiProperty({ example: false })
  onSite!: boolean;

  @ApiPropertyOptional({ nullable: true })
  latitude!: number | null;

  @ApiPropertyOptional({ nullable: true })
  longitude!: number | null;
}

export class MemoryAuthorResponseDto {
  @ApiProperty({ example: 'Minh' })
  authorName!: string;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  expiresAt!: Date | null;
}

export class MemoryReactorResponseDto {
  @ApiProperty()
  userId!: string;

  @ApiProperty({ example: 'Minh' })
  name!: string;

  @ApiProperty({ example: '❤️' })
  emoji!: string;

  @ApiProperty({ example: false })
  isYou!: boolean;

  @ApiProperty({ example: true })
  isMember!: boolean;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;
}

export class MemoryReactorsResponseDto {
  @ApiProperty({ type: [MemoryReactorResponseDto] })
  items!: MemoryReactorResponseDto[];

  @ApiProperty({ type: [MemoryReactionResponseDto] })
  reactions!: MemoryReactionResponseDto[];

  @ApiPropertyOptional({ nullable: true })
  nextCursor!: string | null;
}
