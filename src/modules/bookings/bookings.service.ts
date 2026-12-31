import { Injectable, Optional } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error';
import { BookingStatus } from '../../shared/enums/booking-status.enum';
import { BookingVisibility } from '../../shared/enums/booking-visibility.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import {
  SIGNED_URL_TTL_SECONDS,
  UPLOAD_TTL_MS,
} from '../media/media.constants';
import { R2Service } from '../media/r2.service';
import { RealtimeEventsService } from '../realtime/realtime.events';
import { Trip } from '../trips/trip.schema';
import { TripsRepository } from '../trips/trips.repository';
import { displayNameOf } from '../users/user-names';
import { UsersRepository } from '../users/users.repository';
import { BookingCryptoService } from './booking-crypto.service';
import { BookingsRepository } from './bookings.repository';
import {
  BookingAttachmentUploadResponseDto,
  BookingAttachmentUrlResponseDto,
  BookingResponseDto,
  ConfirmBookingAttachmentDto,
  CreateBookingDto,
  InitiateBookingAttachmentDto,
  MAX_ATTACHMENTS_PER_BOOKING,
  MAX_BOOKING_FILE_BYTES,
  UpdateBookingDto,
} from './dto/booking.dto';
import { TripBooking } from './trip-booking.schema';

const MAX_BOOKINGS_PER_TRIP = 100;
const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error as { code?: unknown }).code === 11000;

const extensionForAttachment = (contentType: string): string => {
  switch (contentType.toLowerCase()) {
    case 'application/pdf':
      return 'pdf';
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

const hasValidMagicBytes = (contentType: string, bytes: Buffer): boolean => {
  switch (contentType.toLowerCase()) {
    case 'application/pdf':
      return bytes.length >= 5 && bytes.subarray(0, 5).equals(PDF_MAGIC);
    case 'image/jpeg':
      return (
        bytes.length >= 3 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff
      );
    case 'image/png':
      return bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_MAGIC);
    case 'image/webp':
      return (
        bytes.length >= 12 &&
        bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
        bytes.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
};

const normalizeOptional = (value: string | null | undefined): string | null => {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const visibilityOf = (booking: TripBooking): BookingVisibility =>
  booking.visibility ?? BookingVisibility.Group;

@Injectable()
export class BookingsService {
  constructor(
    private readonly repository: BookingsRepository,
    private readonly trips: TripsRepository,
    private readonly users: UsersRepository,
    @Optional() private readonly r2?: R2Service,
    @Optional() private readonly realtime?: RealtimeEventsService,
    @Optional() private readonly crypto?: BookingCryptoService,
  ) {}

  async list(trip: Trip, userId: string): Promise<BookingResponseDto[]> {
    const allBookings = await this.repository.listByTrip(trip.id);
    const visible = allBookings.filter(
      (booking) =>
        visibilityOf(booking) !== BookingVisibility.Private ||
        booking.createdBy === userId,
    );
    const role = this.trips.roleOf(trip, userId);
    const names = await this.resolveNames(
      visible.map((entry) => entry.createdBy),
    );
    return visible.map((booking) =>
      this.toResponse(booking, names, userId, role),
    );
  }

  async create(
    trip: Trip,
    userId: string,
    input: CreateBookingDto,
  ): Promise<BookingResponseDto> {
    const title = input.title.trim();
    if (!title) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Booking title cannot be empty.',
      );
    }

    this.validateDateTimeRange(
      normalizeOptional(input.startDate),
      normalizeOptional(input.startTime),
      normalizeOptional(input.endDate),
      normalizeOptional(input.endTime),
    );

    if ((await this.repository.countByTrip(trip.id)) >= MAX_BOOKINGS_PER_TRIP) {
      throw new ApiError(
        400,
        'BOOKINGS_FULL',
        `A trip can have at most ${MAX_BOOKINGS_PER_TRIP} bookings.`,
      );
    }

    const id = input.id?.trim() || `bkg_${randomUUID().replace(/-/g, '')}`;
    const role = this.trips.roleOf(trip, userId);
    const visibility = input.visibility ?? BookingVisibility.Group;
    const rawCode = normalizeOptional(input.confirmationCode);
    const storedCode = this.encryptCode(trip.id, id, rawCode);

    let created: TripBooking;
    try {
      created = await this.repository.create({
        id,
        tripId: trip.id,
        type: input.type,
        status: input.status ?? BookingStatus.Confirmed,
        visibility,
        title,
        providerName: normalizeOptional(input.providerName),
        confirmationCode: storedCode,
        startDate: normalizeOptional(input.startDate),
        startTime: normalizeOptional(input.startTime),
        endDate: normalizeOptional(input.endDate),
        endTime: normalizeOptional(input.endTime),
        location: normalizeOptional(input.location),
        referenceUrl: normalizeOptional(input.referenceUrl),
        note: normalizeOptional(input.note),
        attachments: [],
        version: 1,
        createdBy: userId,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(
          409,
          'BOOKING_EXISTS',
          'A booking with this id already exists.',
        );
      }
      throw error;
    }

    if (visibility === BookingVisibility.Group) {
      await this.realtime?.emitTripEvent(trip.id, 'booking:updated', {
        tripId: trip.id,
        bookingId: created.id,
        actorId: userId,
      });
    }

    const names = await this.resolveNames([created.createdBy]);
    return this.toResponse(created, names, userId, role);
  }

  async update(
    trip: Trip,
    userId: string,
    bookingId: string,
    input: UpdateBookingDto,
  ): Promise<BookingResponseDto> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);
    const role = this.assertCanEdit(trip, userId, existing);

    const hasChanges =
      input.type !== undefined ||
      input.status !== undefined ||
      input.visibility !== undefined ||
      input.title !== undefined ||
      input.providerName !== undefined ||
      input.confirmationCode !== undefined ||
      input.startDate !== undefined ||
      input.startTime !== undefined ||
      input.endDate !== undefined ||
      input.endTime !== undefined ||
      input.location !== undefined ||
      input.referenceUrl !== undefined ||
      input.note !== undefined;

    if (!hasChanges) {
      throw new ApiError(
        400,
        'NO_FIELDS_TO_UPDATE',
        'Provide at least one field to update.',
      );
    }

    const patch: Record<string, unknown> = {};
    if (input.type !== undefined) patch.type = input.type;
    if (input.status !== undefined) patch.status = input.status;
    if (input.visibility !== undefined) {
      if (
        input.visibility !== visibilityOf(existing) &&
        existing.createdBy !== userId
      ) {
        throw new ApiError(
          403,
          'BOOKING_CREATOR_REQUIRED',
          'Only the booking creator can change its privacy setting.',
        );
      }
      patch.visibility = input.visibility;
    }
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'Booking title cannot be empty.',
        );
      }
      patch.title = title;
    }
    if (input.providerName !== undefined) {
      patch.providerName = normalizeOptional(input.providerName);
    }
    if (input.confirmationCode !== undefined) {
      patch.confirmationCode = this.encryptCode(
        trip.id,
        existing.id,
        normalizeOptional(input.confirmationCode),
      );
    }
    if (input.startDate !== undefined) {
      patch.startDate = normalizeOptional(input.startDate);
    }
    if (input.startTime !== undefined) {
      patch.startTime = normalizeOptional(input.startTime);
    }
    if (input.endDate !== undefined) {
      patch.endDate = normalizeOptional(input.endDate);
    }
    if (input.endTime !== undefined) {
      patch.endTime = normalizeOptional(input.endTime);
    }
    if (input.location !== undefined) {
      patch.location = normalizeOptional(input.location);
    }
    if (input.referenceUrl !== undefined) {
      patch.referenceUrl = normalizeOptional(input.referenceUrl);
    }
    if (input.note !== undefined) {
      patch.note = normalizeOptional(input.note);
    }

    this.validateDateTimeRange(
      (patch.startDate as string | null | undefined) !== undefined
        ? (patch.startDate as string | null)
        : existing.startDate,
      (patch.startTime as string | null | undefined) !== undefined
        ? (patch.startTime as string | null)
        : existing.startTime,
      (patch.endDate as string | null | undefined) !== undefined
        ? (patch.endDate as string | null)
        : existing.endDate,
      (patch.endTime as string | null | undefined) !== undefined
        ? (patch.endTime as string | null)
        : existing.endTime,
    );

    const updated = await this.repository.updateWithVersion(
      trip.id,
      bookingId,
      input.expectedVersion,
      patch,
    );

    if (!updated) {
      const latest = await this.repository.findOne(trip.id, bookingId);
      if (!latest) {
        throw new ApiError(
          404,
          'BOOKING_NOT_FOUND',
          'The booking was not found.',
        );
      }
      throw new ApiError(
        409,
        'BOOKING_VERSION_CONFLICT',
        'This booking was updated by someone else. Reload and try again.',
        undefined,
        latest.version,
      );
    }

    if (
      visibilityOf(existing) === BookingVisibility.Group ||
      visibilityOf(updated) === BookingVisibility.Group
    ) {
      await this.realtime?.emitTripEvent(trip.id, 'booking:updated', {
        tripId: trip.id,
        bookingId: updated.id,
        actorId: userId,
        version: updated.version,
      });
    }

    const names = await this.resolveNames([updated.createdBy]);
    return this.toResponse(updated, names, userId, role);
  }

  async remove(trip: Trip, userId: string, bookingId: string): Promise<void> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);
    this.assertCanEdit(trip, userId, existing);

    const deleted = await this.repository.deleteOne(trip.id, bookingId);
    if (!deleted) {
      throw new ApiError(
        404,
        'BOOKING_NOT_FOUND',
        'The booking was not found.',
      );
    }

    if (this.r2 && existing.attachments?.length) {
      await Promise.all(
        existing.attachments.map((item) => this.r2!.deleteObjectKey(item.key)),
      );
    }

    if (visibilityOf(existing) === BookingVisibility.Group) {
      await this.realtime?.emitTripEvent(trip.id, 'booking:updated', {
        tripId: trip.id,
        bookingId,
        actorId: userId,
        deleted: true,
      });
    }
  }

  async uploadAttachmentFile(
    trip: Trip,
    userId: string,
    bookingId: string,
    input: { fileName: string; contentType: string; bytes: Buffer },
  ): Promise<BookingResponseDto> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);
    const role = this.assertCanEdit(trip, userId, existing);

    if (!this.r2?.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Attachment storage is not configured yet.',
      );
    }

    if ((existing.attachments?.length ?? 0) >= MAX_ATTACHMENTS_PER_BOOKING) {
      throw new ApiError(
        400,
        'BOOKING_ATTACHMENTS_FULL',
        `A booking can have at most ${MAX_ATTACHMENTS_PER_BOOKING} attachments.`,
      );
    }

    const normalizedType = input.contentType.toLowerCase();
    const ext = extensionForAttachment(normalizedType);
    if (!ext) {
      throw new ApiError(
        400,
        'UNSUPPORTED_ATTACHMENT_TYPE',
        'Only PDF, JPEG, PNG, and WebP files are supported.',
      );
    }

    if (
      input.bytes.length <= 0 ||
      input.bytes.length > MAX_BOOKING_FILE_BYTES
    ) {
      throw new ApiError(
        400,
        'INVALID_ATTACHMENT_SIZE',
        `Attachment size must be between 1 byte and ${MAX_BOOKING_FILE_BYTES} bytes.`,
      );
    }

    if (!hasValidMagicBytes(normalizedType, input.bytes)) {
      throw new ApiError(
        400,
        'INVALID_ATTACHMENT_CONTENT',
        'Uploaded file content does not match the declared file type.',
      );
    }

    const attachmentId = `att_${randomBytes(12).toString('hex')}`;
    const aad = this.attachmentAad(trip.id, bookingId, attachmentId);
    const protectedPayload = this.crypto
      ? this.crypto.encryptBuffer(input.bytes, aad)
      : { bytes: input.bytes, encrypted: false };
    const storedExt = protectedPayload.encrypted ? 'enc' : ext;
    const key = this.attachmentKey(trip.id, bookingId, attachmentId, storedExt);
    const storedContentType = protectedPayload.encrypted
      ? 'application/octet-stream'
      : normalizedType;

    await this.r2.putObjectKey(key, storedContentType, protectedPayload.bytes);

    const safeName =
      input.fileName.trim().slice(0, 200) || `ticket-${attachmentId}.${ext}`;
    const updated = await this.repository.addAttachment(
      trip.id,
      bookingId,
      {
        id: attachmentId,
        key,
        fileName: safeName,
        contentType: normalizedType,
        sizeBytes: input.bytes.length,
        encrypted: protectedPayload.encrypted,
        uploadedBy: userId,
        uploadedAt: new Date(),
      },
      MAX_ATTACHMENTS_PER_BOOKING,
    );

    if (!updated) {
      await this.r2.deleteObjectKey(key);
      throw new ApiError(
        400,
        'BOOKING_ATTACHMENTS_FULL',
        `A booking can have at most ${MAX_ATTACHMENTS_PER_BOOKING} attachments.`,
      );
    }

    if (visibilityOf(updated) === BookingVisibility.Group) {
      await this.realtime?.emitTripEvent(trip.id, 'booking:updated', {
        tripId: trip.id,
        bookingId: updated.id,
        actorId: userId,
        version: updated.version,
      });
    }

    const names = await this.resolveNames([updated.createdBy]);
    return this.toResponse(updated, names, userId, role);
  }

  async downloadAttachmentFile(
    trip: Trip,
    userId: string,
    bookingId: string,
    attachmentId: string,
  ): Promise<{ bytes: Buffer; fileName: string; contentType: string }> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);

    const attachment = (existing.attachments ?? []).find(
      (item) => item.id === attachmentId,
    );
    if (!attachment) {
      throw new ApiError(
        404,
        'BOOKING_ATTACHMENT_NOT_FOUND',
        'The requested attachment was not found.',
      );
    }

    if (!this.r2?.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Attachment storage is not configured yet.',
      );
    }

    const stored = await this.r2.getObjectKey(attachment.key);
    if (!stored) {
      throw new ApiError(
        404,
        'BOOKING_ATTACHMENT_NOT_FOUND',
        'The requested attachment file could not be found in storage.',
      );
    }

    const aad = this.attachmentAad(trip.id, bookingId, attachmentId);
    const bytes = this.crypto
      ? this.crypto.decryptBuffer(stored.bytes, aad)
      : stored.bytes;

    return {
      bytes,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
    };
  }

  async initiateAttachmentUpload(
    trip: Trip,
    userId: string,
    bookingId: string,
    input: InitiateBookingAttachmentDto,
  ): Promise<BookingAttachmentUploadResponseDto> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);
    this.assertCanEdit(trip, userId, existing);

    if (!this.r2?.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Attachment storage is not configured yet.',
      );
    }

    if ((existing.attachments?.length ?? 0) >= MAX_ATTACHMENTS_PER_BOOKING) {
      throw new ApiError(
        400,
        'BOOKING_ATTACHMENTS_FULL',
        `A booking can have at most ${MAX_ATTACHMENTS_PER_BOOKING} attachments.`,
      );
    }

    const ext = extensionForAttachment(input.contentType);
    if (!ext) {
      throw new ApiError(
        400,
        'UNSUPPORTED_ATTACHMENT_TYPE',
        'Only PDF, JPEG, PNG, and WebP files are supported.',
      );
    }

    const attachmentId = `att_${randomBytes(12).toString('hex')}`;
    const key = this.attachmentKey(trip.id, bookingId, attachmentId, ext);
    const expiresInSeconds = Math.floor(UPLOAD_TTL_MS / 1000);
    const uploadUrl = await this.r2.presignPutKey(
      key,
      input.contentType,
      expiresInSeconds,
    );

    return {
      attachmentId,
      key,
      uploadUrl,
      expiresAt: new Date(Date.now() + UPLOAD_TTL_MS).toISOString(),
    };
  }

  async confirmAttachmentUpload(
    trip: Trip,
    userId: string,
    bookingId: string,
    input: ConfirmBookingAttachmentDto,
  ): Promise<BookingResponseDto> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);
    const role = this.assertCanEdit(trip, userId, existing);

    if (!this.r2?.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Attachment storage is not configured yet.',
      );
    }

    const ext = extensionForAttachment(input.contentType);
    const expectedKey = this.attachmentKey(
      trip.id,
      bookingId,
      input.attachmentId,
      ext,
    );
    if (!ext || input.key !== expectedKey) {
      throw new ApiError(
        400,
        'INVALID_ATTACHMENT_KEY',
        'Attachment key does not match this booking.',
      );
    }

    const head = await this.r2.headKey(input.key);
    if (!head) {
      throw new ApiError(
        409,
        'UPLOAD_NOT_STORED',
        'Upload the file to storage before completing it.',
      );
    }

    if (
      head.size <= 0 ||
      head.size > MAX_BOOKING_FILE_BYTES ||
      head.size !== input.sizeBytes ||
      head.contentType.toLowerCase() !== input.contentType.toLowerCase()
    ) {
      throw new ApiError(
        409,
        'UPLOAD_OBJECT_MISMATCH',
        'Uploaded file does not match its metadata.',
      );
    }

    const updated = await this.repository.addAttachment(
      trip.id,
      bookingId,
      {
        id: input.attachmentId,
        key: input.key,
        fileName: input.fileName.trim(),
        contentType: input.contentType,
        sizeBytes: head.size,
        encrypted: false,
        uploadedBy: userId,
        uploadedAt: new Date(),
      },
      MAX_ATTACHMENTS_PER_BOOKING,
    );

    if (!updated) {
      await this.r2.deleteObjectKey(input.key);
      throw new ApiError(
        400,
        'BOOKING_ATTACHMENTS_FULL',
        `A booking can have at most ${MAX_ATTACHMENTS_PER_BOOKING} attachments.`,
      );
    }

    if (visibilityOf(updated) === BookingVisibility.Group) {
      await this.realtime?.emitTripEvent(trip.id, 'booking:updated', {
        tripId: trip.id,
        bookingId: updated.id,
        actorId: userId,
        version: updated.version,
      });
    }

    const names = await this.resolveNames([updated.createdBy]);
    return this.toResponse(updated, names, userId, role);
  }

  async getAttachmentUrl(
    trip: Trip,
    userId: string,
    bookingId: string,
    attachmentId: string,
  ): Promise<BookingAttachmentUrlResponseDto> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);

    const attachment = (existing.attachments ?? []).find(
      (item) => item.id === attachmentId,
    );
    if (!attachment) {
      throw new ApiError(
        404,
        'BOOKING_ATTACHMENT_NOT_FOUND',
        'The requested attachment was not found.',
      );
    }

    if (attachment.encrypted) {
      throw new ApiError(
        400,
        'ENCRYPTED_ATTACHMENT_USE_CONTENT',
        'Encrypted attachments must be fetched via the authenticated content endpoint.',
      );
    }

    if (!this.r2?.enabled) {
      throw new ApiError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Attachment storage is not configured yet.',
      );
    }

    const url = await this.r2.presignGet(
      attachment.key,
      SIGNED_URL_TTL_SECONDS,
    );
    return {
      url,
      fileName: attachment.fileName,
      contentType: attachment.contentType,
      expiresAt: new Date(
        Date.now() + SIGNED_URL_TTL_SECONDS * 1000,
      ).toISOString(),
    };
  }

  async removeAttachment(
    trip: Trip,
    userId: string,
    bookingId: string,
    attachmentId: string,
  ): Promise<BookingResponseDto> {
    const existing = await this.findBookingOrThrow(trip.id, bookingId);
    this.assertCanView(userId, existing);
    const role = this.assertCanEdit(trip, userId, existing);

    const attachment = (existing.attachments ?? []).find(
      (item) => item.id === attachmentId,
    );
    if (!attachment) {
      throw new ApiError(
        404,
        'BOOKING_ATTACHMENT_NOT_FOUND',
        'The requested attachment was not found.',
      );
    }

    const updated = await this.repository.removeAttachment(
      trip.id,
      bookingId,
      attachmentId,
    );
    if (!updated) {
      throw new ApiError(
        404,
        'BOOKING_NOT_FOUND',
        'The booking was not found.',
      );
    }

    await this.r2?.deleteObjectKey(attachment.key);

    if (visibilityOf(updated) === BookingVisibility.Group) {
      await this.realtime?.emitTripEvent(trip.id, 'booking:updated', {
        tripId: trip.id,
        bookingId: updated.id,
        actorId: userId,
        version: updated.version,
      });
    }

    const names = await this.resolveNames([updated.createdBy]);
    return this.toResponse(updated, names, userId, role);
  }

  private codeAad(tripId: string, bookingId: string): string {
    return `booking-code:${tripId}:${bookingId}`;
  }

  private attachmentAad(
    tripId: string,
    bookingId: string,
    attachmentId: string,
  ): string {
    return `booking-file:${tripId}:${bookingId}:${attachmentId}`;
  }

  private encryptCode(
    tripId: string,
    bookingId: string,
    value: string | null,
  ): string | null {
    if (!value) {
      return null;
    }
    return this.crypto
      ? this.crypto.encryptText(value, this.codeAad(tripId, bookingId))
      : value;
  }

  private decryptCode(
    tripId: string,
    bookingId: string,
    value: string | null,
  ): string | null {
    if (!value) {
      return null;
    }
    return this.crypto
      ? this.crypto.decryptText(value, this.codeAad(tripId, bookingId))
      : value;
  }

  private attachmentKey(
    tripId: string,
    bookingId: string,
    attachmentId: string,
    ext: string,
  ): string {
    return `bookings/${tripId}/${bookingId}/${attachmentId}.${ext}`;
  }

  private async findBookingOrThrow(
    tripId: string,
    bookingId: string,
  ): Promise<TripBooking> {
    const existing = await this.repository.findOne(tripId, bookingId);
    if (!existing) {
      throw new ApiError(
        404,
        'BOOKING_NOT_FOUND',
        'The booking was not found.',
      );
    }
    return existing;
  }

  private assertCanView(userId: string, booking: TripBooking): void {
    if (
      visibilityOf(booking) === BookingVisibility.Private &&
      booking.createdBy !== userId
    ) {
      throw new ApiError(
        404,
        'BOOKING_NOT_FOUND',
        'The booking was not found.',
      );
    }
  }

  private assertCanEdit(
    trip: Trip,
    userId: string,
    booking: TripBooking,
  ): TripRole | null {
    const role = this.trips.roleOf(trip, userId);
    if (visibilityOf(booking) === BookingVisibility.Private) {
      if (booking.createdBy !== userId) {
        throw new ApiError(
          404,
          'BOOKING_NOT_FOUND',
          'The booking was not found.',
        );
      }
      return role;
    }

    const allowed =
      role === TripRole.Owner ||
      role === TripRole.Editor ||
      booking.createdBy === userId;
    if (!allowed) {
      throw new ApiError(
        403,
        'BOOKING_OWNER_REQUIRED',
        'Members can only edit or delete bookings they created.',
      );
    }
    return role;
  }

  private validateDateTimeRange(
    startDate: string | null,
    startTime: string | null,
    endDate: string | null,
    endTime: string | null,
  ): void {
    if (startDate && endDate && endDate < startDate) {
      throw new ApiError(
        400,
        'INVALID_BOOKING_RANGE',
        'End date cannot be earlier than start date.',
      );
    }
    const sameDay = Boolean(startDate && (!endDate || endDate === startDate));
    if (sameDay && startTime && endTime && endTime <= startTime) {
      throw new ApiError(
        400,
        'INVALID_BOOKING_RANGE',
        'End time must be after start time on the same day.',
      );
    }
  }

  private async resolveNames(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) {
      return new Map();
    }
    const users = await this.users.findManyByIds(unique);
    const names = new Map<string, string>();
    for (const user of users) {
      names.set(user._id.toString(), displayNameOf(user));
    }
    return names;
  }

  private toResponse(
    booking: TripBooking,
    names: Map<string, string>,
    callerId: string,
    role: TripRole | null,
  ): BookingResponseDto {
    const createdAt =
      booking.createdAt instanceof Date
        ? booking.createdAt.toISOString()
        : new Date().toISOString();
    const updatedAt =
      booking.updatedAt instanceof Date
        ? booking.updatedAt.toISOString()
        : createdAt;
    const visibility = visibilityOf(booking);
    const canEdit =
      visibility === BookingVisibility.Private
        ? booking.createdBy === callerId
        : role === TripRole.Owner ||
          role === TripRole.Editor ||
          booking.createdBy === callerId;

    return {
      id: booking.id,
      tripId: booking.tripId,
      type: booking.type,
      status: booking.status,
      visibility,
      title: booking.title,
      providerName: booking.providerName ?? null,
      confirmationCode: this.decryptCode(
        booking.tripId,
        booking.id,
        booking.confirmationCode ?? null,
      ),
      startDate: booking.startDate ?? null,
      startTime: booking.startTime ?? null,
      endDate: booking.endDate ?? null,
      endTime: booking.endTime ?? null,
      location: booking.location ?? null,
      referenceUrl: booking.referenceUrl ?? null,
      note: booking.note ?? null,
      attachments: (booking.attachments ?? []).map((item) => ({
        id: item.id,
        fileName: item.fileName,
        contentType: item.contentType,
        sizeBytes: item.sizeBytes,
        encrypted: Boolean(item.encrypted),
        uploadedBy: item.uploadedBy,
        uploadedAt:
          item.uploadedAt instanceof Date
            ? item.uploadedAt.toISOString()
            : new Date().toISOString(),
      })),
      version: booking.version,
      createdBy: booking.createdBy,
      createdByName: names.get(booking.createdBy) ?? 'Thành viên',
      canEdit,
      createdAt,
      updatedAt,
    };
  }
}
