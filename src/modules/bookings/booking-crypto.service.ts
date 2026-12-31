import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import type { SecurityConfig } from '../../config/configuration';

const TEXT_PREFIX = 'enc:v1:';
const BINARY_MAGIC = Buffer.from('TBE1', 'ascii');
const IV_BYTES = 12;
const TAG_BYTES = 16;

const deriveKey = (raw: string): Buffer | null => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  if (/^[A-Za-z0-9+/]{43}=?$/.test(trimmed)) {
    const decoded = Buffer.from(trimmed, 'base64');
    if (decoded.length === 32) {
      return decoded;
    }
  }
  return createHash('sha256').update(trimmed, 'utf8').digest();
};

@Injectable()
export class BookingCryptoService {
  private readonly logger = new Logger(BookingCryptoService.name);
  private readonly key: Buffer | null;

  constructor(config?: ConfigService) {
    const security = config?.get<SecurityConfig>('security');
    const rawKey =
      security?.bookingEncryptionKey ??
      process.env.BOOKING_ENCRYPTION_KEY ??
      '';
    this.key = deriveKey(rawKey);
    if (!this.key && process.env.NODE_ENV !== 'test') {
      this.logger.warn(
        'BOOKING_ENCRYPTION_KEY is not set; booking codes and attachments will be stored without application-level encryption.',
      );
    }
  }

  get enabled(): boolean {
    return this.key !== null;
  }

  encryptText(value: string | null, aad: string): string | null {
    if (value === null) {
      return null;
    }
    if (!this.key) {
      return value;
    }
    if (value.startsWith(TEXT_PREFIX)) {
      return value;
    }

    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const encrypted = Buffer.concat([
      cipher.update(value, 'utf8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `${TEXT_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  decryptText(value: string | null, aad: string): string | null {
    if (value === null) {
      return null;
    }
    if (!value.startsWith(TEXT_PREFIX)) {
      return value;
    }
    if (!this.key) {
      throw new ApiError(
        503,
        'BOOKING_ENCRYPTION_NOT_CONFIGURED',
        'Booking encryption key is required to read protected confirmation codes.',
      );
    }

    const parts = value.slice(TEXT_PREFIX.length).split(':');
    if (parts.length !== 3) {
      throw new ApiError(
        500,
        'BOOKING_DECRYPTION_FAILED',
        'Could not decrypt booking confirmation code.',
      );
    }

    try {
      const iv = Buffer.from(parts[0], 'base64url');
      const tag = Buffer.from(parts[1], 'base64url');
      const ciphertext = Buffer.from(parts[2], 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([
        decipher.update(ciphertext),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      throw new ApiError(
        500,
        'BOOKING_DECRYPTION_FAILED',
        'Could not decrypt booking confirmation code.',
      );
    }
  }

  encryptBuffer(
    plain: Buffer,
    aad: string,
  ): { bytes: Buffer; encrypted: boolean } {
    if (!this.key) {
      return { bytes: plain, encrypted: false };
    }
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(aad, 'utf8'));
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      bytes: Buffer.concat([BINARY_MAGIC, iv, tag, encrypted]),
      encrypted: true,
    };
  }

  decryptBuffer(stored: Buffer, aad: string): Buffer {
    if (
      stored.length < BINARY_MAGIC.length + IV_BYTES + TAG_BYTES ||
      !stored.subarray(0, BINARY_MAGIC.length).equals(BINARY_MAGIC)
    ) {
      return stored;
    }
    if (!this.key) {
      throw new ApiError(
        503,
        'BOOKING_ENCRYPTION_NOT_CONFIGURED',
        'Booking encryption key is required to read protected ticket attachments.',
      );
    }

    try {
      const ivStart = BINARY_MAGIC.length;
      const tagStart = ivStart + IV_BYTES;
      const dataStart = tagStart + TAG_BYTES;
      const iv = stored.subarray(ivStart, tagStart);
      const tag = stored.subarray(tagStart, dataStart);
      const ciphertext = stored.subarray(dataStart);

      const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    } catch {
      throw new ApiError(
        500,
        'BOOKING_DECRYPTION_FAILED',
        'Could not decrypt booking attachment.',
      );
    }
  }
}
