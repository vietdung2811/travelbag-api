import { ApiError } from '../../common/errors/api-error';
import { MediaService } from '../media/media.service';
import { PlacesService } from '../places/places.service';
import { SocialSafetyRepository } from '../social/social-safety.repository';
import { UserDocument } from '../users/user.schema';
import { UsersRepository } from '../users/users.repository';
import { ProfileService } from './profile.service';

type UserRow = {
  _id: { toString(): string };
  email: string;
  displayName: string | null;
  bio: string | null;
  hometown: string | null;
  hometownPlaceId: string | null;
  birthday: string | null;
  avatarPhotoId: string | null;
  profileVersion: number;
};

const OBJECT_ID = '665f1c2b9a1e4b0012345678';

const user = (overrides: Partial<UserRow> = {}): UserDocument =>
  ({
    _id: { toString: () => OBJECT_ID },
    email: 'minh@travelbag.app',
    displayName: null,
    bio: null,
    hometown: null,
    hometownPlaceId: null,
    birthday: null,
    avatarPhotoId: null,
    profileVersion: 0,
    ...overrides,
  }) as unknown as UserDocument;

const build = () => {
  const users = {
    findById: jest.fn(),
    updateProfileWithVersion: jest.fn(),
  } as unknown as UsersRepository;
  const media = {
    read: jest.fn(),
    optional: jest.fn(),
  } as unknown as MediaService;
  const places = {
    resolveHometown: jest.fn(),
    resolveHometownLabel: jest.fn().mockResolvedValue(null),
  } as unknown as PlacesService;

  return {
    service: new ProfileService(users, media, places),
    users: users as unknown as {
      findById: jest.Mock;
      updateProfileWithVersion: jest.Mock;
    },
    media: media as unknown as { read: jest.Mock; optional: jest.Mock },
    places: places as unknown as {
      resolveHometown: jest.Mock;
      resolveHometownLabel: jest.Mock;
    },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('ProfileService', () => {
  describe('get', () => {
    it('falls back to the email local part and nulls missing fields', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(user());

      await expect(service.get(OBJECT_ID)).resolves.toEqual({
        displayName: 'minh',
        email: 'minh@travelbag.app',
        bio: null,
        hometown: null,
        birthday: null,
        avatarPhotoId: null,
        avatarUrl: null,
        version: 0,
        hometownPlaceId: null,
        hometownRequiresGoogleAttribution: false,
      });
    });

    it('returns 404 for a malformed account id', async () => {
      const { service, users } = build();

      await expectApiError(service.get('not-an-id'), 404, 'USER_NOT_FOUND');
      expect(users.findById).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('saves trimmed fields and returns the next version', async () => {
      const { service, users } = build();
      const stored = user({ displayName: 'Old', profileVersion: 2 });
      users.findById.mockResolvedValue(stored);
      users.updateProfileWithVersion.mockResolvedValue(
        user({
          displayName: 'Minh',
          bio: 'Đi để trở về',
          hometown: 'Đà Lạt',
          birthday: '1999-08-20',
          profileVersion: 3,
        }),
      );

      const result = await service.update(OBJECT_ID, {
        displayName: '  Minh  ',
        bio: '  Đi để trở về  ',
        hometown: ' Đà Lạt ',
        birthday: '1999-08-20',
        expectedVersion: 2,
      });

      expect(users.updateProfileWithVersion).toHaveBeenCalledWith(
        OBJECT_ID,
        2,
        {
          displayName: 'Minh',
          bio: 'Đi để trở về',
          hometown: 'Đà Lạt',
          birthday: '1999-08-20',
          avatarPhotoId: null,
          hometownPlaceId: null,
        },
      );
      expect(result.version).toBe(3);
      expect(result.displayName).toBe('Minh');
    });

    it('rejects an empty display name', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, { displayName: '   ', expectedVersion: 0 }),
        400,
        'INVALID_DISPLAY_NAME',
      );
    });

    it('rejects a display name over 60 characters', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'a'.repeat(61),
          expectedVersion: 0,
        }),
        400,
        'INVALID_DISPLAY_NAME',
      );
    });

    it('rejects control characters in the display name', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'Minh\u0007',
          expectedVersion: 0,
        }),
        400,
        'INVALID_DISPLAY_NAME',
      );
    });

    it('rejects an over-long bio', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          bio: 'b'.repeat(301),
          expectedVersion: 0,
        }),
        400,
        'INVALID_PROFILE',
      );
    });

    it('rejects a negative expected version', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, { displayName: 'Minh', expectedVersion: -1 }),
        400,
        'INVALID_PROFILE',
      );
    });

    it('rejects an impossible calendar date', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          birthday: '2026-02-31',
          expectedVersion: 0,
        }),
        400,
        'INVALID_BIRTHDAY',
      );
    });

    it('rejects a birthday before 1900', async () => {
      const { service } = build();

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          birthday: '1899-12-31',
          expectedVersion: 0,
        }),
        400,
        'INVALID_BIRTHDAY',
      );
    });

    it('rejects a stale version', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(user({ profileVersion: 3 }));

      await expectApiError(
        service.update(OBJECT_ID, { displayName: 'Minh', expectedVersion: 2 }),
        409,
        'PROFILE_CONFLICT',
      );
    });

    it('treats a missing stored version as zero', async () => {
      const { service, users } = build();
      const legacy = user();
      delete (legacy as { profileVersion?: number }).profileVersion;
      users.findById.mockResolvedValue(legacy);
      users.updateProfileWithVersion.mockResolvedValue(
        user({ displayName: 'Minh', profileVersion: 1 }),
      );

      await expect(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          expectedVersion: 0,
        }),
      ).resolves.toMatchObject({ version: 1 });
    });

    it('returns a conflict when the atomic write loses a race', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(user());
      users.updateProfileWithVersion.mockResolvedValue(null);

      await expectApiError(
        service.update(OBJECT_ID, { displayName: 'Minh', expectedVersion: 0 }),
        409,
        'PROFILE_CONFLICT',
      );
    });

    it('clears a Google hometown when the selection is explicitly null', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(
        user({ hometownPlaceId: 'ChIJ1', hometown: null, profileVersion: 1 }),
      );
      users.updateProfileWithVersion.mockResolvedValue(
        user({ displayName: 'Minh', profileVersion: 2 }),
      );

      await service.update(OBJECT_ID, {
        displayName: 'Minh',
        hometownSelection: { providerPlaceId: null },
        expectedVersion: 1,
      });

      expect(users.updateProfileWithVersion).toHaveBeenCalledWith(
        OBJECT_ID,
        1,
        expect.objectContaining({ hometownPlaceId: null, hometown: null }),
      );
    });

    it('preserves an existing Google hometown when selection is omitted', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(
        user({ hometownPlaceId: 'ChIJ1', hometown: null, profileVersion: 1 }),
      );
      users.updateProfileWithVersion.mockResolvedValue(
        user({ displayName: 'Minh', profileVersion: 2 }),
      );

      await service.update(OBJECT_ID, {
        displayName: 'Minh',
        hometown: 'Đà Lạt',
        expectedVersion: 1,
      });

      expect(users.updateProfileWithVersion).toHaveBeenCalledWith(
        OBJECT_ID,
        1,
        expect.objectContaining({ hometownPlaceId: 'ChIJ1', hometown: null }),
      );
    });

    it('propagates 503 when Google Places is unavailable for a new hometown', async () => {
      const { service, users, places } = build();
      users.findById.mockResolvedValue(user());
      places.resolveHometown.mockRejectedValue(
        new ApiError(
          503,
          'GOOGLE_PLACES_UNAVAILABLE',
          'Google Places service is currently unavailable.',
        ),
      );

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          hometownSelection: { providerPlaceId: 'ChIJ-new' },
          expectedVersion: 0,
        }),
        503,
        'GOOGLE_PLACES_UNAVAILABLE',
      );
    });

    it('resolves and stores a verified Google hometown selection', async () => {
      const { service, users, places } = build();
      users.findById.mockResolvedValue(user());
      places.resolveHometown.mockResolvedValue({
        providerPlaceId: 'ChIJ-dn',
        text: 'Đà Nẵng, Việt Nam',
        type: 'city',
        requiresGoogleAttribution: true,
      });
      places.resolveHometownLabel.mockResolvedValue('Đà Nẵng, Việt Nam');
      users.updateProfileWithVersion.mockResolvedValue(
        user({
          displayName: 'Minh',
          hometown: null,
          hometownPlaceId: 'ChIJ-dn',
          profileVersion: 1,
        }),
      );

      await expect(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          hometownSelection: { providerPlaceId: 'ChIJ-dn' },
          expectedVersion: 0,
        }),
      ).resolves.toMatchObject({
        hometown: 'Đà Nẵng, Việt Nam',
        hometownPlaceId: 'ChIJ-dn',
        hometownRequiresGoogleAttribution: true,
      });
    });

    it('rejects an avatar that media has not processed yet', async () => {
      const { service, users, media } = build();
      users.findById.mockResolvedValue(user());
      media.read.mockRejectedValue(
        new ApiError(
          409,
          'MEDIA_NOT_READY',
          'Photo processing is not complete.',
        ),
      );

      await expectApiError(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          avatarPhotoId: 'photo-1',
          expectedVersion: 0,
        }),
        409,
        'MEDIA_NOT_READY',
      );
    });

    it('stores a ready avatar and returns its thumbnail', async () => {
      const { service, users, media } = build();
      users.findById.mockResolvedValue(user());
      media.read.mockResolvedValue({
        id: 'photo-1',
        url: 'https://cdn.example/full.jpg',
        thumbnailUrl: 'https://cdn.example/thumb.jpg',
        expiresAt: new Date(),
      });
      media.optional.mockResolvedValue({
        id: 'photo-1',
        url: 'https://cdn.example/full.jpg',
        thumbnailUrl: 'https://cdn.example/thumb.jpg',
        expiresAt: new Date(),
      });
      users.updateProfileWithVersion.mockResolvedValue(
        user({
          displayName: 'Minh',
          avatarPhotoId: 'photo-1',
          profileVersion: 1,
        }),
      );

      await expect(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          avatarPhotoId: 'photo-1',
          expectedVersion: 0,
        }),
      ).resolves.toMatchObject({
        avatarPhotoId: 'photo-1',
        avatarUrl: 'https://cdn.example/thumb.jpg',
      });
    });

    it('keeps an avatar id the account already owns', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(
        user({ avatarPhotoId: 'photo-1', profileVersion: 1 }),
      );
      users.updateProfileWithVersion.mockResolvedValue(
        user({
          displayName: 'Minh',
          avatarPhotoId: 'photo-1',
          profileVersion: 2,
        }),
      );

      await expect(
        service.update(OBJECT_ID, {
          displayName: 'Minh',
          avatarPhotoId: 'photo-1',
          expectedVersion: 1,
        }),
      ).resolves.toMatchObject({ avatarPhotoId: 'photo-1', avatarUrl: null });
    });
  });

  describe('getPublic', () => {
    it('hides birthday, email and the Google id', async () => {
      const { service, users } = build();
      users.findById.mockResolvedValue(
        user({
          displayName: 'Minh',
          bio: 'Hello',
          hometown: null,
          hometownPlaceId: 'ChIJ1',
          birthday: '1999-08-20',
          profileVersion: 4,
        }),
      );

      await expect(service.getPublic('viewer', OBJECT_ID)).resolves.toEqual({
        userId: OBJECT_ID,
        displayName: 'Minh',
        bio: 'Hello',
        hometown: null,
        avatarUrl: null,
        isYou: false,
        hometownRequiresGoogleAttribution: false,
        isBlocked: false,
      });
    });

    it('reflects one-way block status from SocialSafetyRepository', async () => {
      const { users, media, places } = build();
      const safety = {
        isBlocked: jest.fn().mockResolvedValue(true),
      } as unknown as SocialSafetyRepository;
      const service = new ProfileService(
        users as unknown as UsersRepository,
        media as unknown as MediaService,
        places as unknown as PlacesService,
        safety,
      );
      users.findById.mockResolvedValue(user({ displayName: 'Minh' }));

      const view = await service.getPublic('viewer', OBJECT_ID);
      expect(view.isBlocked).toBe(true);

      const selfView = await service.getPublic(OBJECT_ID, OBJECT_ID);
      expect(selfView.isBlocked).toBe(false);
    });
  });
});
