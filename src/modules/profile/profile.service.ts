import { Injectable, Optional } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import { ApiError } from '../../common/errors/api-error';
import { MediaService } from '../media/media.service';
import { PlacesService } from '../places/places.service';
import { SocialSafetyRepository } from '../social/social-safety.repository';
import { UserDocument } from '../users/user.schema';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import {
  ProfileResponseDto,
  PublicProfileResponseDto,
} from './dto/profile-response.dto';
import { ProfileWriteDto } from './dto/profile-write.dto';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= 0x1f || (code >= 0x7f && code <= 0x9f);
  });

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
};

const isRealDate = (value: string): boolean => {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

@Injectable()
export class ProfileService {
  constructor(
    private readonly users: UsersRepository,
    private readonly media: MediaService,
    private readonly places: PlacesService,
    @Optional() private readonly safety?: SocialSafetyRepository,
  ) {}

  async get(userId: string): Promise<ProfileResponseDto> {
    return this.toPrivate(await this.required(userId));
  }

  async getPublic(
    viewerId: string,
    userId: string,
  ): Promise<PublicProfileResponseDto> {
    const user = await this.required(userId);
    const targetId = user._id.toString();
    const hometown = await this.resolveHometownDisplay(user);
    const isBlocked =
      viewerId !== targetId && this.safety
        ? await this.safety.isBlocked(viewerId, targetId)
        : false;
    return {
      userId: targetId,
      displayName: displayNameOf(user),
      bio: user.bio ?? null,
      hometown: hometown.text,
      avatarUrl: await this.avatarUrl(user),
      isYou: viewerId === targetId,
      hometownRequiresGoogleAttribution: hometown.requiresGoogleAttribution,
      isBlocked,
    };
  }

  async update(
    userId: string,
    input: ProfileWriteDto,
  ): Promise<ProfileResponseDto> {
    const displayName = clean(input.displayName);
    const bio = clean(input.bio);
    const hometown = clean(input.hometown);
    const birthday = clean(input.birthday);
    const avatarPhotoId = clean(input.avatarPhotoId);
    const expectedVersion = input.expectedVersion ?? 0;

    if (
      !displayName ||
      displayName.length > 60 ||
      hasControlCharacter(displayName)
    ) {
      throw new ApiError(
        400,
        'INVALID_DISPLAY_NAME',
        'Use a display name of 1–60 characters.',
      );
    }

    if (
      (bio?.length ?? 0) > 300 ||
      (hometown?.length ?? 0) > 100 ||
      expectedVersion < 0
    ) {
      throw new ApiError(
        400,
        'INVALID_PROFILE',
        'Keep your bio under 300 characters and hometown under 100 characters.',
      );
    }

    if (birthday !== null && !this.validBirthday(birthday)) {
      throw new ApiError(
        400,
        'INVALID_BIRTHDAY',
        'Enter a real birthday using YYYY-MM-DD, between 1900 and today.',
      );
    }

    const user = await this.required(userId);
    const currentVersion = user.profileVersion ?? 0;

    if (currentVersion !== expectedVersion) {
      throw this.conflict();
    }

    const currentAvatar = user.avatarPhotoId ?? null;
    if (avatarPhotoId !== null && avatarPhotoId !== currentAvatar) {
      await this.media.read(userId, avatarPhotoId);
    }

    let hometownPlaceId = user.hometownPlaceId ?? null;
    let nextHometown = hometown;

    if (input.hometownSelection !== undefined) {
      const requested = clean(input.hometownSelection.providerPlaceId);
      if (requested !== null && requested !== hometownPlaceId) {
        await this.places.resolveHometown(requested);
      }
      hometownPlaceId = requested;
    }

    if (hometownPlaceId !== null) {
      nextHometown = null;
    }

    const updated = await this.users.updateProfileWithVersion(
      userId,
      expectedVersion,
      {
        displayName,
        bio,
        hometown: nextHometown,
        birthday,
        avatarPhotoId,
        hometownPlaceId,
      },
    );

    if (!updated) {
      throw this.conflict();
    }

    return this.toPrivate(updated);
  }

  private async required(userId: string): Promise<UserDocument> {
    const user = isValidObjectId(userId)
      ? await this.users.findById(userId)
      : null;
    if (!user) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'Account not found.');
    }
    return user;
  }

  private async toPrivate(user: UserDocument): Promise<ProfileResponseDto> {
    const hometown = await this.resolveHometownDisplay(user);
    return {
      displayName: displayNameOf(user),
      email: user.email,
      bio: user.bio ?? null,
      hometown: hometown.text,
      birthday: user.birthday ?? null,
      avatarPhotoId: user.avatarPhotoId ?? null,
      avatarUrl: await this.avatarUrl(user),
      version: user.profileVersion ?? 0,
      hometownPlaceId: user.hometownPlaceId ?? null,
      hometownRequiresGoogleAttribution: hometown.requiresGoogleAttribution,
    };
  }

  private async resolveHometownDisplay(
    user: UserDocument,
  ): Promise<{ text: string | null; requiresGoogleAttribution: boolean }> {
    if (!user.hometownPlaceId) {
      return {
        text: user.hometown ?? null,
        requiresGoogleAttribution: false,
      };
    }
    const label = await this.places.resolveHometownLabel(user.hometownPlaceId);
    return {
      text: label,
      requiresGoogleAttribution: label !== null,
    };
  }

  private async avatarUrl(user: UserDocument): Promise<string | null> {
    if (!user.avatarPhotoId) {
      return null;
    }
    const photo = await this.media.optional(
      user._id.toString(),
      user.avatarPhotoId,
    );
    return photo ? (photo.thumbnailUrl ?? photo.url) : null;
  }

  private validBirthday(value: string): boolean {
    if (!isRealDate(value)) {
      return false;
    }
    const today = new Date().toISOString().slice(0, 10);
    return value >= '1900-01-01' && value <= today;
  }

  private conflict(): ApiError {
    return new ApiError(
      409,
      'PROFILE_CONFLICT',
      'Your profile changed elsewhere. Reload it before saving again.',
    );
  }
}
