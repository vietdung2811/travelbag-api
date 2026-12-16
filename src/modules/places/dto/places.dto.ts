import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type { AreaType, HometownType } from '../places.constants';

export class LocationBiasDto {
  @ApiProperty({ example: 21.0285 })
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @ApiProperty({ example: 105.8542 })
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;

  @ApiProperty({ example: 30000 })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(50000)
  radiusMeters!: number;
}

export class PlaceAutocompleteDto {
  @ApiProperty({ example: 'Văn Miếu' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  input!: string;

  @ApiPropertyOptional({ example: '4bbaedc4-09a9-42a8-8e75-cf855d33ab63' })
  @IsOptional()
  @IsUUID('4')
  sessionToken?: string;

  @ApiPropertyOptional({ type: LocationBiasDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocationBiasDto)
  locationBias?: LocationBiasDto;
}

export class AreaAutocompleteDto extends PlaceAutocompleteDto {
  @ApiPropertyOptional({ enum: ['hometown'] })
  @IsOptional()
  @IsIn(['hometown'])
  scope?: 'hometown';
}

export class PlaceDetailsDto {
  @ApiProperty({ example: 'ChIJN1t_tDeuEmsRUsoyG83frY4' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  providerPlaceId!: string;

  @ApiPropertyOptional({ example: '4bbaedc4-09a9-42a8-8e75-cf855d33ab63' })
  @IsOptional()
  @IsUUID('4')
  sessionToken?: string;
}

export class NearbyPlacesDto {
  @ApiProperty({ example: 21.0285 })
  @Type(() => Number)
  @IsNumber()
  latitude!: number;

  @ApiProperty({ example: 105.8542 })
  @Type(() => Number)
  @IsNumber()
  longitude!: number;
}

export class TrendingPlacesQueryDto {
  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(30)
  limit?: number;

  @ApiPropertyOptional({ example: 'VN' })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  countryCode?: string;
}

export class TripPlaceSuggestionsQueryDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  anchorPlaceIds?: string | string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  dayId?: string;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  radiusKm?: number;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  limit?: number;
}

export class PlaceSuggestionResponseDto {
  @ApiProperty()
  providerPlaceId!: string;

  @ApiProperty()
  text!: string;

  @ApiProperty()
  mainText!: string;

  @ApiProperty()
  secondaryText!: string;
}

export class PlaceAutocompleteResponseDto {
  @ApiProperty({ type: [PlaceSuggestionResponseDto] })
  suggestions!: PlaceSuggestionResponseDto[];

  @ApiProperty({ example: 'google' })
  provider!: 'google';

  @ApiProperty({ example: true })
  requiresGoogleAttribution!: boolean;
}

export class AreaSuggestionResponseDto extends PlaceSuggestionResponseDto {
  @ApiProperty({ enum: ['city', 'province', 'country', 'region'] })
  type!: AreaType;
}

export class AreaAutocompleteResponseDto {
  @ApiProperty({ type: [AreaSuggestionResponseDto] })
  suggestions!: AreaSuggestionResponseDto[];

  @ApiProperty({ example: 'google' })
  provider!: 'google';

  @ApiProperty({ example: true })
  requiresGoogleAttribution!: boolean;
}

export class PlaceDetailsResponseDto {
  @ApiProperty({ example: 'google' })
  provider!: 'google';

  @ApiProperty()
  providerPlaceId!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  address!: string | null;

  @ApiPropertyOptional({ nullable: true })
  latitude!: number | null;

  @ApiPropertyOptional({ nullable: true })
  longitude!: number | null;

  @ApiPropertyOptional({ nullable: true })
  photo!: string | null;

  @ApiProperty()
  cacheExpiresAt!: Date;

  @ApiPropertyOptional({ nullable: true })
  viewport!: {
    southwestLatitude: number;
    southwestLongitude: number;
    northeastLatitude: number;
    northeastLongitude: number;
  } | null;

  @ApiPropertyOptional({ nullable: true })
  rating!: number | null;

  @ApiPropertyOptional({ nullable: true })
  userRatingCount!: number | null;

  @ApiPropertyOptional({ nullable: true })
  countryCode!: string | null;

  @ApiPropertyOptional({ nullable: true })
  countryName!: string | null;

  @ApiProperty({ example: true })
  requiresGoogleAttribution!: boolean;
}

export class HometownDetailsResponseDto {
  @ApiProperty()
  providerPlaceId!: string;

  @ApiProperty()
  text!: string;

  @ApiProperty({ enum: ['city', 'province', 'country'] })
  type!: HometownType;

  @ApiProperty({ example: true })
  requiresGoogleAttribution!: boolean;
}

export class NearbyPlaceItemDto {
  @ApiProperty()
  providerPlaceId!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  address!: string | null;

  @ApiProperty()
  latitude!: number;

  @ApiProperty()
  longitude!: number;

  @ApiProperty()
  distanceMeters!: number;

  @ApiProperty({ enum: ['poi', 'area'] })
  kind!: 'poi' | 'area';
}

export class NearbyPlacesResponseDto {
  @ApiProperty({ type: [NearbyPlaceItemDto] })
  items!: NearbyPlaceItemDto[];

  @ApiProperty({ example: 'google' })
  provider!: 'google';

  @ApiProperty({ example: true })
  requiresGoogleAttribution!: boolean;
}
