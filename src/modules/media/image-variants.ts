import sharp from 'sharp';
import {
  FEED_EDGE,
  JPEG_QUALITY,
  MAX_PIXELS,
  THUMBNAIL_EDGE,
} from './media.constants';

export type ImageVariants = {
  width: number;
  height: number;
  original: Buffer;
  thumbnail: Buffer;
  feed: Buffer;
};

export class InvalidImageError extends Error {}

const ORIENTATION_SWAPS = new Set([5, 6, 7, 8]);

const sanitizeOriginal = (
  bytes: Buffer,
  contentType: string,
): Promise<Buffer> => {
  const pipeline = sharp(bytes, {
    limitInputPixels: MAX_PIXELS,
    failOn: 'error',
  }).rotate();

  switch (contentType) {
    case 'image/png':
      return pipeline.png().toBuffer();
    case 'image/webp':
      return pipeline.webp({ quality: JPEG_QUALITY }).toBuffer();
    default:
      return pipeline
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: JPEG_QUALITY })
        .toBuffer();
  }
};

const resize = (bytes: Buffer, edge: number): Promise<Buffer> =>
  sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .rotate()
    .resize({
      width: edge,
      height: edge,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();

export const generateVariants = async (
  bytes: Buffer,
  contentType = 'image/jpeg',
): Promise<ImageVariants> => {
  try {
    const metadata = await sharp(bytes, {
      limitInputPixels: MAX_PIXELS,
    }).metadata();
    if (!metadata.width || !metadata.height) {
      throw new InvalidImageError('Image cannot be decoded.');
    }

    const swap = ORIENTATION_SWAPS.has(metadata.orientation ?? 1);
    const width = swap ? metadata.height : metadata.width;
    const height = swap ? metadata.width : metadata.height;

    if (width * height > MAX_PIXELS) {
      throw new InvalidImageError('Image exceeds the decoded pixel limit.');
    }

    return {
      width,
      height,
      original: await sanitizeOriginal(bytes, contentType),
      thumbnail: await resize(bytes, THUMBNAIL_EDGE),
      feed: await resize(bytes, FEED_EDGE),
    };
  } catch (error) {
    if (error instanceof InvalidImageError) {
      throw error;
    }
    throw new InvalidImageError(
      error instanceof Error ? error.message : 'Image cannot be decoded.',
    );
  }
};
