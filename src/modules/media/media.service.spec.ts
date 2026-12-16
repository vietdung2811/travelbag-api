import { ApiError } from '../../common/errors/api-error';
import { MediaRepository } from './media.repository';
import { MediaStatus, MediaUploadDocument } from './media.schema';
import { MediaQueue } from './media.queue';
import { MediaService } from './media.service';
import { R2Service } from './r2.service';

const OWNER = '665f1c2b9a1e4b0000000001';

const media = (
  overrides: Partial<MediaUploadDocument> = {},
): MediaUploadDocument =>
  ({
    id: 'a'.repeat(32) + '.jpg',
    ownerId: OWNER,
    status: MediaStatus.Uploading,
    uploadId: 'upload-1',
    contentType: 'image/jpeg',
    originalBytes: 2048,
    uploadExpiresAt: new Date(Date.now() + 600_000),
    sourceETag: null,
    processedPrefix: null,
    leaseId: null,
    leaseExpiresAt: null,
    attempts: 0,
    width: null,
    height: null,
    errorCode: null,
    ...overrides,
  }) as unknown as MediaUploadDocument;

const build = (enabled = true) => {
  const repository = {
    create: jest.fn(),
    findById: jest.fn(),
    findOwned: jest.fn(),
    markPending: jest.fn(),
    markDeleted: jest.fn(),
  } as unknown as MediaRepository;
  const storage = {
    enabled,
    presignPut: jest.fn(),
    presignGet: jest.fn(),
    head: jest.fn(),
    deleteMedia: jest.fn(),
  } as unknown as R2Service;
  const queue = { publish: jest.fn() } as unknown as MediaQueue;

  return {
    service: new MediaService(repository, storage, queue),
    repository: repository as unknown as {
      create: jest.Mock;
      findOwned: jest.Mock;
      markPending: jest.Mock;
      markDeleted: jest.Mock;
    },
    storage: storage as unknown as {
      presignPut: jest.Mock;
      presignGet: jest.Mock;
      head: jest.Mock;
      deleteMedia: jest.Mock;
    },
    queue: queue as unknown as { publish: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('MediaService', () => {
  describe('create', () => {
    it('reports media as disabled without storage configuration', async () => {
      const { service } = build(false);

      await expectApiError(
        service.create(OWNER, { contentType: 'image/jpeg', size: 1024 }),
        503,
        'MEDIA_DISABLED',
      );
    });

    it('rejects an empty or oversized photo', async () => {
      const { service } = build();

      await expectApiError(
        service.create(OWNER, { contentType: 'image/jpeg', size: 0 }),
        400,
        'INVALID_PHOTO_SIZE',
      );
      await expectApiError(
        service.create(OWNER, {
          contentType: 'image/jpeg',
          size: 10 * 1024 * 1024 + 1,
        }),
        400,
        'INVALID_PHOTO_SIZE',
      );
    });

    it('rejects an unsupported content type', async () => {
      const { service } = build();

      await expectApiError(
        service.create(OWNER, { contentType: 'image/gif', size: 1024 }),
        400,
        'INVALID_PHOTO_TYPE',
      );
    });

    it('returns a presigned session and stores the upload', async () => {
      const { service, repository, storage } = build();
      storage.presignPut.mockResolvedValue('https://r2.example/put');
      repository.create.mockImplementation(
        (value: Partial<MediaUploadDocument>) => Promise.resolve(media(value)),
      );

      const session = await service.create(OWNER, {
        contentType: 'image/png',
        size: 4096,
      });

      expect(session.putUrl).toBe('https://r2.example/put');
      expect(session.method).toBe('PUT');
      expect(session.mediaId).toMatch(/^[a-f0-9]{32}\.png$/);
      expect(session.requiredHeaders).toEqual({ 'Content-Type': 'image/png' });
      expect(session.statusUrl).toBe(`/v1/media/${session.mediaId}/status`);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ownerId: OWNER,
          contentType: 'image/png',
          originalBytes: 4096,
          status: MediaStatus.Uploading,
        }),
      );
    });
  });

  describe('complete', () => {
    it('hides an upload owned by someone else', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(null);

      await expectApiError(
        service.complete(OWNER, 'a'.repeat(32) + '.jpg', 'upload-1'),
        404,
        'UPLOAD_NOT_FOUND',
      );
    });

    it('rejects a mismatched upload id', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(media());

      await expectApiError(
        service.complete(OWNER, media().id, 'other-upload'),
        404,
        'UPLOAD_NOT_FOUND',
      );
    });

    it('rejects an expired upload session', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(
        media({ uploadExpiresAt: new Date(Date.now() - 1000) }),
      );

      await expectApiError(
        service.complete(OWNER, media().id, 'upload-1'),
        410,
        'UPLOAD_EXPIRED',
      );
    });

    it('requires the object to be stored first', async () => {
      const { service, repository, storage } = build();
      repository.findOwned.mockResolvedValue(media());
      storage.head.mockResolvedValue(null);

      await expectApiError(
        service.complete(OWNER, media().id, 'upload-1'),
        409,
        'UPLOAD_NOT_STORED',
      );
    });

    it('rejects an object whose size or type changed', async () => {
      const { service, repository, storage } = build();
      repository.findOwned.mockResolvedValue(media());
      storage.head.mockResolvedValue({
        size: 999,
        contentType: 'image/jpeg',
        etag: '"etag-1"',
      });

      await expectApiError(
        service.complete(OWNER, media().id, 'upload-1'),
        409,
        'UPLOAD_OBJECT_MISMATCH',
      );
    });

    it('marks the upload pending and queues processing', async () => {
      const { service, repository, storage, queue } = build();
      repository.findOwned.mockResolvedValue(media());
      storage.head.mockResolvedValue({
        size: 2048,
        contentType: 'image/jpeg',
        etag: '"etag-1"',
      });
      repository.markPending.mockResolvedValue(true);

      const result = await service.complete(OWNER, media().id, 'upload-1');

      expect(result).toEqual({
        mediaId: media().id,
        status: MediaStatus.Pending,
        errorCode: null,
      });
      expect(repository.markPending).toHaveBeenCalledWith(
        media().id,
        OWNER,
        'upload-1',
        '"etag-1"',
      );
      expect(queue.publish).toHaveBeenCalledWith({
        mediaId: media().id,
        ownerId: OWNER,
      });
    });

    it('returns the current status for an already completed upload', async () => {
      const { service, repository, storage, queue } = build();
      repository.findOwned.mockResolvedValue(
        media({ status: MediaStatus.Ready }),
      );

      const result = await service.complete(OWNER, media().id, 'upload-1');

      expect(result.status).toBe(MediaStatus.Ready);
      expect(storage.head).not.toHaveBeenCalled();
      expect(queue.publish).not.toHaveBeenCalled();
    });
  });

  describe('status', () => {
    it('reports an expired uploading session', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(
        media({ uploadExpiresAt: new Date(Date.now() - 1000) }),
      );

      await expect(service.status(OWNER, media().id)).resolves.toMatchObject({
        status: MediaStatus.Expired,
      });
    });

    it('re-dispatches a pending job while polling', async () => {
      const { service, repository, queue } = build();
      repository.findOwned.mockResolvedValue(
        media({ status: MediaStatus.Pending }),
      );

      const result = await service.status(OWNER, media().id);

      expect(result.status).toBe(MediaStatus.Pending);
      expect(queue.publish).toHaveBeenCalledTimes(1);
    });
  });

  describe('read', () => {
    it('rejects a malformed media id', async () => {
      const { service } = build();

      await expectApiError(
        service.read(OWNER, 'not-a-media-id'),
        404,
        'PHOTO_NOT_FOUND',
      );
    });

    it('answers 409 while processing is not complete', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(
        media({ status: MediaStatus.Processing }),
      );

      await expectApiError(
        service.read(OWNER, media().id),
        409,
        'MEDIA_NOT_READY',
      );
    });

    it('answers 410 for an expired upload', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(
        media({ uploadExpiresAt: new Date(Date.now() - 1000) }),
      );

      await expectApiError(
        service.read(OWNER, media().id),
        410,
        'UPLOAD_EXPIRED',
      );
    });

    it('signs the original and both variants of a ready photo', async () => {
      const { service, repository, storage } = build();
      repository.findOwned.mockResolvedValue(
        media({
          status: MediaStatus.Ready,
          processedPrefix: 'photos/hash/id/processed/lease',
        }),
      );
      storage.presignGet
        .mockResolvedValueOnce('https://cdn/full')
        .mockResolvedValueOnce('https://cdn/thumb')
        .mockResolvedValueOnce('https://cdn/feed');

      const result = await service.read(OWNER, media().id);

      expect(result).toMatchObject({
        url: 'https://cdn/full',
        thumbnailUrl: 'https://cdn/thumb',
        feedUrl: 'https://cdn/feed',
        processingStatus: MediaStatus.Ready,
      });
      expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it('returns null through optional() instead of throwing', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(null);

      await expect(service.optional(OWNER, media().id)).resolves.toBeNull();
    });
  });

  describe('remove', () => {
    it('404s a photo owned by someone else', async () => {
      const { service, repository } = build();
      repository.findOwned.mockResolvedValue(null);

      await expectApiError(
        service.remove(OWNER, media().id),
        404,
        'PHOTO_NOT_FOUND',
      );
    });

    it('marks the photo deleted and removes its objects', async () => {
      const { service, repository, storage } = build();
      repository.findOwned.mockResolvedValue(
        media({
          status: MediaStatus.Ready,
          processedPrefix: 'photos/hash/id/processed/lease-1',
        }),
      );

      await service.remove(OWNER, media().id);

      expect(repository.markDeleted).toHaveBeenCalledWith(media().id, OWNER);
      expect(storage.deleteMedia).toHaveBeenCalledWith(
        OWNER,
        media().id,
        'photos/hash/id/processed/lease-1',
      );
    });
  });
});
