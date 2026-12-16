export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_PIXELS = 40_000_000;
export const UPLOAD_TTL_MS = 10 * 60 * 1000;
export const SIGNED_URL_TTL_SECONDS = 5 * 60;
export const PROCESSING_LEASE_MS = 2 * 60 * 1000;
export const MAX_PROCESSING_ATTEMPTS = 3;
export const RETRY_DELAY_MS = 5_000;
export const THUMBNAIL_EDGE = 320;
export const FEED_EDGE = 1280;
export const JPEG_QUALITY = 82;

export const SUPPORTED_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedContentType = (typeof SUPPORTED_CONTENT_TYPES)[number];

export const extensionOf = (contentType: string): string => {
  switch (contentType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return '';
  }
};

export const MEDIA_ID_PATTERN = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
