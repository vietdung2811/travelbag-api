import sharp from 'sharp';
import { MediaProcessor } from './media.processor';
import { MediaRepository } from './media.repository';
import { MediaStatus, MediaUploadDocument } from './media.schema';
import { R2Service, StoredObjectChangedError } from './r2.service';

const OWNER = '665f1c2b9a1e4b0000000001';
const MEDIA_ID = 'b'.repeat(32) + '.jpg';

const media = (
  overrides: Partial<MediaUploadDocument> = {},
): MediaUploadDocument =>
  ({
    id: MEDIA_ID,
    ownerId: OWNER,
    status: MediaStatus.Pending,
    uploadId: 'upload-1',
    contentType: 'image/jpeg',
    originalBytes: 2048,
    uploadExpiresAt: new Date(0),
    sourceETag: '"etag-1"',
    processedPrefix: null,
    leaseId: null,
    leaseExpiresAt: null,
    attempts: 1,
    width: null,
    height: null,
    errorCode: null,
    ...overrides,
  }) as unknown as MediaUploadDocument;

const build = () => {
  const repository = {
    claim: jest.fn(),
    markReady: jest.fn(),
    markFailed: jest.fn(),
    release: jest.fn(),
  } as unknown as MediaRepository;
  const storage = {
    download: jest.fn(),
    writeProcessed: jest.fn(),
  } as unknown as R2Service;

  return {
    processor: new MediaProcessor(repository, storage),
    repository: repository as unknown as {
      claim: jest.Mock;
      markReady: jest.Mock;
      markFailed: jest.Mock;
      release: jest.Mock;
    },
    storage: storage as unknown as {
      download: jest.Mock;
      writeProcessed: jest.Mock;
    },
  };
};

describe('MediaProcessor', () => {
  let jpeg: Buffer;

  beforeAll(async () => {
    jpeg = await sharp({
      create: {
        width: 640,
        height: 480,
        channels: 3,
        background: '#3366aa',
      },
    })
      .jpeg()
      .toBuffer();
  });

  it('does nothing when another worker holds the lease', async () => {
    const { processor, repository } = build();
    repository.claim.mockResolvedValue(null);

    await expect(
      processor.process({ mediaId: MEDIA_ID, ownerId: OWNER }),
    ).resolves.toBe('done');
    expect(repository.markReady).not.toHaveBeenCalled();
  });

  it('writes both variants and strips EXIF GPS metadata before marking ready', async () => {
    const { processor, repository, storage } = build();
    const withExif = await sharp(jpeg)
      .withExif({
        IFD0: { Make: 'TravelBagTestCam' },
        IFD3: { GPSLatitudeRef: 'N', GPSLongitudeRef: 'E' },
      })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    repository.claim.mockResolvedValue(media());
    storage.download.mockResolvedValue(withExif);
    storage.writeProcessed.mockResolvedValue('photos/hash/id/processed/lease');

    const outcome = await processor.process({
      mediaId: MEDIA_ID,
      ownerId: OWNER,
    });

    expect(outcome).toBe('done');
    const [, , , contentType, original, variants] = storage.writeProcessed.mock
      .calls[0] as [
      string,
      string,
      string,
      string,
      Buffer,
      {
        width: number;
        height: number;
        original: Buffer;
        thumbnail: Buffer;
        feed: Buffer;
      },
    ];
    expect(contentType).toBe('image/jpeg');
    expect(original.equals(variants.original)).toBe(true);
    expect((await sharp(original).metadata()).exif).toBeUndefined();
    expect((await sharp(variants.thumbnail).metadata()).exif).toBeUndefined();
    expect((await sharp(variants.feed).metadata()).exif).toBeUndefined();
    expect(variants.width).toBe(640);
    expect(variants.height).toBe(480);
    expect(variants.thumbnail.length).toBeGreaterThan(0);
    expect(variants.feed.length).toBeGreaterThan(0);

    const [id, leaseId, values] = repository.markReady.mock.calls[0] as [
      string,
      string,
      { width: number; height: number; processedPrefix: string },
    ];
    expect(id).toBe(MEDIA_ID);
    expect(typeof leaseId).toBe('string');
    expect(values).toEqual({
      width: 640,
      height: 480,
      processedPrefix: 'photos/hash/id/processed/lease',
    });
  });

  it('fails fast on an image that cannot be decoded', async () => {
    const { processor, repository, storage } = build();
    repository.claim.mockResolvedValue(media());
    storage.download.mockResolvedValue(Buffer.from('not an image'));

    const outcome = await processor.process({
      mediaId: MEDIA_ID,
      ownerId: OWNER,
    });

    expect(outcome).toBe('failed');
    expect(repository.markFailed).toHaveBeenCalledWith(
      MEDIA_ID,
      expect.any(String),
      'INVALID_IMAGE',
    );
    expect(repository.release).not.toHaveBeenCalled();
  });

  it('fails when the stored object changed after completion', async () => {
    const { processor, repository, storage } = build();
    repository.claim.mockResolvedValue(media());
    storage.download.mockRejectedValue(new StoredObjectChangedError());

    const outcome = await processor.process({
      mediaId: MEDIA_ID,
      ownerId: OWNER,
    });

    expect(outcome).toBe('failed');
    expect(repository.markFailed).toHaveBeenCalledWith(
      MEDIA_ID,
      expect.any(String),
      'SOURCE_CHANGED',
    );
  });

  it('releases the lease and retries a transient storage failure', async () => {
    const { processor, repository, storage } = build();
    repository.claim.mockResolvedValue(media({ attempts: 1 }));
    storage.download.mockRejectedValue(new Error('network down'));

    const outcome = await processor.process({
      mediaId: MEDIA_ID,
      ownerId: OWNER,
    });

    expect(outcome).toBe('retry');
    expect(repository.release).toHaveBeenCalledWith(
      MEDIA_ID,
      expect.any(String),
    );
    expect(repository.markFailed).not.toHaveBeenCalled();
  });

  it('gives up after the third failed attempt', async () => {
    const { processor, repository, storage } = build();
    repository.claim.mockResolvedValue(media({ attempts: 3 }));
    storage.download.mockRejectedValue(new Error('network down'));

    const outcome = await processor.process({
      mediaId: MEDIA_ID,
      ownerId: OWNER,
    });

    expect(outcome).toBe('failed');
    expect(repository.markFailed).toHaveBeenCalledWith(
      MEDIA_ID,
      expect.any(String),
      'PROCESSING_FAILED',
    );
  });
});
