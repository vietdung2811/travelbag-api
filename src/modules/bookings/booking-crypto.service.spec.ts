import { ConfigService } from '@nestjs/config';
import { BookingCryptoService } from './booking-crypto.service';

const TEST_HEX_KEY =
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const makeService = (bookingEncryptionKey: string) => {
  const config = {
    get: jest.fn((key: string) =>
      key === 'security' ? { bookingEncryptionKey } : undefined,
    ),
  } as unknown as ConfigService;
  return new BookingCryptoService(config);
};

describe('BookingCryptoService', () => {
  it('encrypts and decrypts confirmation codes with AAD binding', () => {
    const crypto = makeService(TEST_HEX_KEY);
    expect(crypto.enabled).toBe(true);

    const encrypted = crypto.encryptText('8K9P2L', 'booking-code:t1:b1');
    expect(encrypted).toBeTruthy();
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain('8K9P2L');

    expect(crypto.decryptText(encrypted, 'booking-code:t1:b1')).toBe('8K9P2L');

    // Wrong AAD must fail authentication
    expect(() =>
      crypto.decryptText(encrypted, 'booking-code:t1:other'),
    ).toThrow();

    // Legacy plaintext passes through unchanged
    expect(crypto.decryptText('LEGACY99', 'booking-code:t1:b1')).toBe(
      'LEGACY99',
    );
  });

  it('encrypts and decrypts binary ticket buffers with TBE1 framing', () => {
    const crypto = makeService(TEST_HEX_KEY);
    const plain = Buffer.from('%PDF-1.7 sample boarding pass', 'utf8');

    const stored = crypto.encryptBuffer(plain, 'booking-file:t1:b1:a1');
    expect(stored.encrypted).toBe(true);
    expect(stored.bytes.subarray(0, 4).toString('ascii')).toBe('TBE1');
    expect(stored.bytes.includes(plain)).toBe(false);

    const decrypted = crypto.decryptBuffer(
      stored.bytes,
      'booking-file:t1:b1:a1',
    );
    expect(decrypted.equals(plain)).toBe(true);

    // Tampered ciphertext fails GCM tag check
    const tampered = Buffer.from(stored.bytes);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() =>
      crypto.decryptBuffer(tampered, 'booking-file:t1:b1:a1'),
    ).toThrow();

    // Legacy unencrypted buffer passes through unchanged
    expect(
      crypto.decryptBuffer(plain, 'booking-file:t1:b1:a1').equals(plain),
    ).toBe(true);
  });

  it('falls back to passthrough when encryption key is unset', () => {
    const crypto = makeService('');
    expect(crypto.enabled).toBe(false);
    expect(crypto.encryptText('8K9P2L', 'aad')).toBe('8K9P2L');
    const plain = Buffer.from('%PDF-1.7');
    expect(crypto.encryptBuffer(plain, 'aad')).toEqual({
      bytes: plain,
      encrypted: false,
    });
  });
});
