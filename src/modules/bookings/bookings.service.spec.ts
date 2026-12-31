import { ConfigService } from '@nestjs/config';
import { ApiError } from '../../common/errors/api-error';
import { BookingStatus } from '../../shared/enums/booking-status.enum';
import { BookingType } from '../../shared/enums/booking-type.enum';
import { BookingVisibility } from '../../shared/enums/booking-visibility.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';
import type { R2Service } from '../media/r2.service';
import type { RealtimeEventsService } from '../realtime/realtime.events';
import type { Trip } from '../trips/trip.schema';
import type { TripsRepository } from '../trips/trips.repository';
import type { UsersRepository } from '../users/users.repository';
import { BookingCryptoService } from './booking-crypto.service';
import type { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import type { TripBooking } from './trip-booking.schema';

const TEST_ENCRYPTION_KEY =
  'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

const makeTrip = (): Trip => ({
  id: 'trip-1',
  ownerId: 'owner-1',
  members: [
    { userId: 'editor-1', role: TripRole.Editor, joinedAt: new Date() },
    { userId: 'member-1', role: TripRole.Member, joinedAt: new Date() },
  ],
  invitation: null,
  name: 'Đà Lạt 3 ngày',
  startDate: '2026-12-20',
  numberOfDays: 3,
  destinations: [],
  note: null,
  status: TripStatus.Active,
  startedAt: new Date(),
  completedAt: null,
  version: 1,
});

const makeBooking = (overrides: Partial<TripBooking> = {}): TripBooking => ({
  id: 'bkg_1',
  tripId: 'trip-1',
  type: BookingType.Flight,
  status: BookingStatus.Confirmed,
  visibility: BookingVisibility.Group,
  title: 'Vietnam Airlines VN214',
  providerName: 'Vietnam Airlines',
  confirmationCode: '8K9P2L',
  startDate: '2026-12-20',
  startTime: '08:30',
  endDate: '2026-12-20',
  endTime: '10:30',
  location: 'Nội Bài T1',
  referenceUrl: null,
  note: 'Hành lý 23kg',
  attachments: [],
  version: 1,
  createdBy: 'owner-1',
  createdAt: new Date('2026-12-18T00:00:00.000Z'),
  updatedAt: new Date('2026-12-18T00:00:00.000Z'),
  ...overrides,
});

const createHarness = (withEncryption = false) => {
  const repository = {
    listByTrip: jest.fn(),
    findOne: jest.fn(),
    countByTrip: jest.fn().mockResolvedValue(0),
    create: jest.fn(),
    updateWithVersion: jest.fn(),
    addAttachment: jest.fn(),
    removeAttachment: jest.fn(),
    deleteOne: jest.fn().mockResolvedValue(true),
    deleteByTrip: jest.fn(),
  };

  const trips = {
    roleOf: jest.fn((trip: Trip, userId: string): TripRole | null => {
      if (trip.ownerId === userId) return TripRole.Owner;
      return trip.members.find((m) => m.userId === userId)?.role ?? null;
    }),
  };

  const users = {
    findManyByIds: jest.fn((ids: string[]) =>
      Promise.resolve(
        ids.map((id) => ({
          _id: { toString: () => id },
          displayName: `User ${id}`,
          email: `${id}@travelbag.app`,
        })),
      ),
    ),
  };

  const r2Store = new Map<string, { bytes: Buffer; contentType: string }>();
  const r2 = {
    enabled: true,
    presignPutKey: jest.fn().mockResolvedValue('https://r2.example.com/put'),
    headKey: jest.fn(),
    presignGet: jest.fn().mockResolvedValue('https://r2.example.com/get'),
    putObjectKey: jest.fn((key: string, contentType: string, bytes: Buffer) => {
      r2Store.set(key, { bytes, contentType });
      return Promise.resolve();
    }),
    getObjectKey: jest.fn((key: string) =>
      Promise.resolve(r2Store.get(key) ?? null),
    ),
    deleteObjectKey: jest.fn((key: string) => {
      r2Store.delete(key);
      return Promise.resolve();
    }),
  };

  const realtime = {
    emitTripEvent: jest.fn().mockResolvedValue(undefined),
  };

  const crypto = withEncryption
    ? new BookingCryptoService({
        get: jest.fn((key: string) =>
          key === 'security'
            ? { bookingEncryptionKey: TEST_ENCRYPTION_KEY }
            : undefined,
        ),
      } as unknown as ConfigService)
    : undefined;

  const service = new BookingsService(
    repository as unknown as BookingsRepository,
    trips as unknown as TripsRepository,
    users as unknown as UsersRepository,
    r2 as unknown as R2Service,
    realtime as unknown as RealtimeEventsService,
    crypto,
  );

  return { service, repository, r2, r2Store, realtime };
};

describe('BookingsService', () => {
  it('allows members to create own bookings and enforces 1-A ownership on update/delete', async () => {
    const { service, repository, realtime } = createHarness();
    const createdDoc = makeBooking({
      id: 'bkg_member_1',
      createdBy: 'member-1',
    });
    repository.create.mockResolvedValue(createdDoc);

    const created = await service.create(makeTrip(), 'member-1', {
      type: BookingType.Flight,
      title: 'Vietnam Airlines VN214',
      confirmationCode: '8K9P2L',
      startDate: '2026-12-20',
      startTime: '08:30',
      endDate: '2026-12-20',
      endTime: '10:30',
    });

    expect(created.canEdit).toBe(true);
    expect(created.createdByName).toBe('User member-1');
    expect(realtime.emitTripEvent).toHaveBeenCalledWith(
      'trip-1',
      'booking:updated',
      expect.objectContaining({ bookingId: 'bkg_member_1' }),
    );

    // Member cannot edit or delete someone else's booking
    repository.findOne.mockResolvedValue(makeBooking({ createdBy: 'owner-1' }));
    await expect(
      service.update(makeTrip(), 'member-1', 'bkg_1', {
        title: 'Sửa trái phép',
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'BOOKING_OWNER_REQUIRED',
    });

    await expect(
      service.remove(makeTrip(), 'member-1', 'bkg_1'),
    ).rejects.toMatchObject({
      status: 403,
      code: 'BOOKING_OWNER_REQUIRED',
    });
  });

  it('rejects invalid date/time ranges and reports 409 version conflicts with currentVersion', async () => {
    const { service, repository } = createHarness();

    await expect(
      service.create(makeTrip(), 'owner-1', {
        type: BookingType.Hotel,
        title: 'Khách sạn Đà Lạt',
        startDate: '2026-12-22',
        endDate: '2026-12-20',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_BOOKING_RANGE',
    });

    repository.findOne
      .mockResolvedValueOnce(makeBooking({ version: 2 }))
      .mockResolvedValueOnce(makeBooking({ version: 3 }));
    repository.updateWithVersion.mockResolvedValue(null);

    try {
      await service.update(makeTrip(), 'owner-1', 'bkg_1', {
        title: 'Bản cũ',
        expectedVersion: 1,
      });
      fail('Expected BOOKING_VERSION_CONFLICT');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).status).toBe(409);
      expect((error as ApiError).code).toBe('BOOKING_VERSION_CONFLICT');
      expect((error as ApiError).currentVersion).toBe(3);
    }
  });

  it('validates R2 key/HEAD on attachment upload, enforces 3-file cap, and cleans up R2 on delete', async () => {
    const { service, repository, r2 } = createHarness();
    const booking = makeBooking();
    repository.findOne.mockResolvedValue(booking);

    const initiated = await service.initiateAttachmentUpload(
      makeTrip(),
      'owner-1',
      'bkg_1',
      {
        fileName: 've-may-bay.pdf',
        contentType: 'application/pdf',
        sizeBytes: 120_000,
      },
    );
    expect(initiated.key).toMatch(
      /^bookings\/trip-1\/bkg_1\/att_[a-f0-9]+\.pdf$/,
    );
    expect(initiated.uploadUrl).toBe('https://r2.example.com/put');

    // Rejects tampered key
    await expect(
      service.confirmAttachmentUpload(makeTrip(), 'owner-1', 'bkg_1', {
        attachmentId: initiated.attachmentId,
        key: 'bookings/other-trip/bkg_1/evil.pdf',
        fileName: 've-may-bay.pdf',
        contentType: 'application/pdf',
        sizeBytes: 120_000,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_ATTACHMENT_KEY',
    });

    // Rejects missing object in R2
    r2.headKey.mockResolvedValueOnce(null);
    await expect(
      service.confirmAttachmentUpload(makeTrip(), 'owner-1', 'bkg_1', {
        attachmentId: initiated.attachmentId,
        key: initiated.key,
        fileName: 've-may-bay.pdf',
        contentType: 'application/pdf',
        sizeBytes: 120_000,
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'UPLOAD_NOT_STORED',
    });

    // Succeeds when R2 HEAD matches size & content-type
    r2.headKey.mockResolvedValueOnce({
      size: 120_000,
      contentType: 'application/pdf',
      etag: '"etag1"',
    });
    const withAttachment = makeBooking({
      version: 2,
      attachments: [
        {
          id: initiated.attachmentId,
          key: initiated.key,
          fileName: 've-may-bay.pdf',
          contentType: 'application/pdf',
          sizeBytes: 120_000,
          uploadedBy: 'owner-1',
          uploadedAt: new Date(),
        },
      ],
    });
    repository.addAttachment.mockResolvedValue(withAttachment);

    const confirmed = await service.confirmAttachmentUpload(
      makeTrip(),
      'owner-1',
      'bkg_1',
      {
        attachmentId: initiated.attachmentId,
        key: initiated.key,
        fileName: 've-may-bay.pdf',
        contentType: 'application/pdf',
        sizeBytes: 120_000,
      },
    );
    expect(confirmed.attachments).toHaveLength(1);

    // Presigned GET works for any trip member
    repository.findOne.mockResolvedValue(withAttachment);
    const signed = await service.getAttachmentUrl(
      makeTrip(),
      'member-1',
      'bkg_1',
      initiated.attachmentId,
    );
    expect(signed.url).toBe('https://r2.example.com/get');

    // Deleting booking deletes stored R2 attachments
    await service.remove(makeTrip(), 'owner-1', 'bkg_1');
    expect(r2.deleteObjectKey).toHaveBeenCalledWith(initiated.key);

    // Enforces max 3 attachments cap
    repository.findOne.mockResolvedValue(
      makeBooking({
        attachments: [
          {
            id: 'a1',
            key: 'k1',
            fileName: '1.pdf',
            contentType: 'application/pdf',
            sizeBytes: 10,
            uploadedBy: 'owner-1',
            uploadedAt: new Date(),
          },
          {
            id: 'a2',
            key: 'k2',
            fileName: '2.pdf',
            contentType: 'application/pdf',
            sizeBytes: 10,
            uploadedBy: 'owner-1',
            uploadedAt: new Date(),
          },
          {
            id: 'a3',
            key: 'k3',
            fileName: '3.pdf',
            contentType: 'application/pdf',
            sizeBytes: 10,
            uploadedBy: 'owner-1',
            uploadedAt: new Date(),
          },
        ],
      }),
    );
    await expect(
      service.initiateAttachmentUpload(makeTrip(), 'owner-1', 'bkg_1', {
        fileName: '4.pdf',
        contentType: 'application/pdf',
        sizeBytes: 10,
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'BOOKING_ATTACHMENTS_FULL',
    });
  });

  it('encrypts confirmation codes and ticket attachments in R2, validates magic bytes, and isolates private bookings', async () => {
    const { service, repository, r2Store, realtime } = createHarness(true);
    const trip = makeTrip();

    // Private booking created by member-1 encrypts PNR and does not broadcast realtime
    repository.create.mockImplementation((doc: TripBooking) =>
      Promise.resolve({
        ...doc,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    const created = await service.create(trip, 'member-1', {
      id: 'bkg_priv_1',
      type: BookingType.Flight,
      visibility: BookingVisibility.Private,
      title: 'Vé máy bay cá nhân',
      confirmationCode: 'VN9988',
    });

    const [persistedArg] = repository.create.mock.calls[0] as [TripBooking];
    expect(persistedArg.confirmationCode).toMatch(/^enc:v1:/);
    expect(persistedArg.confirmationCode).not.toContain('VN9988');
    expect(created.confirmationCode).toBe('VN9988');
    expect(created.visibility).toBe(BookingVisibility.Private);
    expect(realtime.emitTripEvent).not.toHaveBeenCalled();

    // List hides member-1's private booking even from trip owner
    const persistedBooking = {
      ...makeBooking(),
      ...persistedArg,
    };
    repository.listByTrip.mockResolvedValue([
      makeBooking({ id: 'bkg_group_1', visibility: BookingVisibility.Group }),
      persistedBooking,
    ]);

    const ownerList = await service.list(trip, 'owner-1');
    expect(ownerList.map((b) => b.id)).toEqual(['bkg_group_1']);

    const memberList = await service.list(trip, 'member-1');
    expect(memberList.map((b) => b.id)).toEqual(['bkg_group_1', 'bkg_priv_1']);
    expect(memberList[1].confirmationCode).toBe('VN9988');

    // Rejects spoofed file content (HTML disguised as PDF)
    repository.findOne.mockResolvedValue(persistedBooking);
    await expect(
      service.uploadAttachmentFile(trip, 'member-1', 'bkg_priv_1', {
        fileName: 'evil.pdf',
        contentType: 'application/pdf',
        bytes: Buffer.from('<script>alert(1)</script>'),
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_ATTACHMENT_CONTENT',
    });

    // Encrypts valid PDF bytes before writing to R2
    const pdfBytes = Buffer.from('%PDF-1.7 boarding-pass-secret-qr', 'utf8');
    let savedBooking: TripBooking | null = null;
    repository.addAttachment.mockImplementation(
      (_tripId: string, _bookingId: string, attachment: unknown) => {
        savedBooking = {
          ...persistedBooking,
          version: 2,
          attachments: [attachment as TripBooking['attachments'][number]],
        };
        return Promise.resolve(savedBooking);
      },
    );

    const withFile = await service.uploadAttachmentFile(
      trip,
      'member-1',
      'bkg_priv_1',
      {
        fileName: 'boarding-pass.pdf',
        contentType: 'application/pdf',
        bytes: pdfBytes,
      },
    );
    expect(withFile.attachments).toHaveLength(1);
    expect(withFile.attachments[0].encrypted).toBe(true);

    const storedEntries = [...r2Store.entries()];
    expect(storedEntries).toHaveLength(1);
    const [storedKey, storedObj] = storedEntries[0];
    expect(storedKey).toMatch(/\.enc$/);
    expect(storedObj.contentType).toBe('application/octet-stream');
    expect(storedObj.bytes.subarray(0, 4).toString('ascii')).toBe('TBE1');
    expect(storedObj.bytes.includes(pdfBytes)).toBe(false);

    // Owner cannot download member-1's private attachment
    repository.findOne.mockResolvedValue(savedBooking);
    await expect(
      service.downloadAttachmentFile(
        trip,
        'owner-1',
        'bkg_priv_1',
        withFile.attachments[0].id,
      ),
    ).rejects.toMatchObject({
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });

    // Creator downloads and receives decrypted plaintext PDF
    const downloaded = await service.downloadAttachmentFile(
      trip,
      'member-1',
      'bkg_priv_1',
      withFile.attachments[0].id,
    );
    expect(downloaded.contentType).toBe('application/pdf');
    expect(downloaded.bytes.equals(pdfBytes)).toBe(true);

    // Legacy /url endpoint refuses encrypted files
    await expect(
      service.getAttachmentUrl(
        trip,
        'member-1',
        'bkg_priv_1',
        withFile.attachments[0].id,
      ),
    ).rejects.toMatchObject({
      status: 400,
      code: 'ENCRYPTED_ATTACHMENT_USE_CONTENT',
    });
  });
});
