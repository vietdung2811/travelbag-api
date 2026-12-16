import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PlaceProvider } from '../../../shared/enums/place-provider.enum';

export class SocialStopDto {
  @ApiProperty({ example: 'Hồ Xuân Hương' })
  name!: string;

  @ApiProperty({ enum: PlaceProvider, example: PlaceProvider.Manual })
  provider!: PlaceProvider;

  @ApiPropertyOptional({ nullable: true })
  providerPlaceId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  placeId!: string | null;
}

export class SocialDayDto {
  @ApiProperty({ example: 1 })
  dayNumber!: number;

  @ApiProperty({ type: [SocialStopDto] })
  stops!: SocialStopDto[];
}

export class SocialPhotoMetadataDto {
  @ApiProperty({ example: 0 })
  index!: number;

  @ApiProperty({ example: 'Minh Nguyễn' })
  authorName!: string;

  @ApiPropertyOptional({ nullable: true })
  caption!: string | null;

  @ApiProperty()
  sharedAt!: Date;

  @ApiPropertyOptional({ nullable: true })
  stopId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  stopName!: string | null;

  @ApiPropertyOptional({ nullable: true })
  dayNumber!: number | null;

  @ApiPropertyOptional({ nullable: true })
  stopPosition!: number | null;

  @ApiPropertyOptional({ nullable: true })
  providerPlaceId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  placeId!: string | null;
}

export class CommentResponseDto {
  @ApiProperty({ example: 'comment-2026-01' })
  id!: string;

  @ApiProperty({ example: 'An Trần' })
  authorName!: string;

  @ApiProperty({ example: 'Looks amazing!' })
  text!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ example: true })
  canDelete!: boolean;
}

export class PostResponseDto {
  @ApiProperty({ example: 'post-dalat-2026-01' })
  id!: string;

  @ApiProperty({ example: 'Minh Nguyễn' })
  authorName!: string;

  @ApiProperty({ example: true })
  isYou!: boolean;

  @ApiProperty({ example: 'Đà Lạt 3 ngày' })
  title!: string;

  @ApiProperty({ example: 'Three misty days in Da Lat.' })
  caption!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty({ type: [SocialDayDto] })
  days!: SocialDayDto[];

  @ApiProperty({ example: 3 })
  photoCount!: number;

  @ApiProperty({ example: 12 })
  likeCount!: number;

  @ApiProperty({ example: false })
  liked!: boolean;

  @ApiProperty({ example: false })
  saved!: boolean;

  @ApiProperty({ example: 2 })
  commentCount!: number;

  @ApiProperty({ type: [CommentResponseDto] })
  comments!: CommentResponseDto[];

  @ApiProperty({ type: [SocialPhotoMetadataDto] })
  photos!: SocialPhotoMetadataDto[];

  @ApiPropertyOptional({ nullable: true })
  authorAvatarUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  authorAvatarExpiresAt!: Date | null;

  @ApiProperty({ example: '665f1c2b9a1e4b0000001001' })
  authorId!: string;

  @ApiPropertyOptional({ nullable: true, example: 3 })
  memberCount!: number | null;
}

export class PostAuthorResponseDto {
  @ApiProperty({ example: 'Minh Nguyễn' })
  authorName!: string;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  expiresAt!: Date | null;
}

export class FeedResponseDto {
  @ApiProperty({ type: [PostResponseDto] })
  items!: PostResponseDto[];

  @ApiPropertyOptional({ nullable: true })
  nextCursor!: string | null;
}

export class FeedPostBatchResponseDto {
  @ApiProperty({ type: [PostResponseDto] })
  items!: PostResponseDto[];
}

export class CommunityItinerariesResponseDto {
  @ApiProperty({ type: [PostResponseDto] })
  friends!: PostResponseDto[];

  @ApiProperty({ type: [PostResponseDto] })
  popular!: PostResponseDto[];
}

export class AcceptedBatchResponseDto {
  @ApiProperty({ example: 3 })
  accepted!: number;
}
