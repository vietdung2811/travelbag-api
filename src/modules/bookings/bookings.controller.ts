import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiError } from '../../common/errors/api-error';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { BookingsService } from './bookings.service';
import {
  BookingAttachmentUploadResponseDto,
  BookingAttachmentUrlResponseDto,
  BookingResponseDto,
  ConfirmBookingAttachmentDto,
  CreateBookingDto,
  InitiateBookingAttachmentDto,
  MAX_BOOKING_FILE_BYTES,
  UpdateBookingDto,
} from './dto/booking.dto';

const readRawBody = (
  request: AuthenticatedRequest,
  maxBytes: number,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    if (Buffer.isBuffer(request.body)) {
      if (request.body.length > maxBytes) {
        reject(
          new ApiError(
            413,
            'ATTACHMENT_TOO_LARGE',
            `Attachment exceeds the ${maxBytes} byte limit.`,
          ),
        );
        return;
      }
      resolve(request.body);
      return;
    }

    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    request.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        request.resume();
        fail(
          new ApiError(
            413,
            'ATTACHMENT_TOO_LARGE',
            `Attachment exceeds the ${maxBytes} byte limit.`,
          ),
        );
        return;
      }
      chunks.push(buf);
    });

    request.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, total));
    });

    request.on('error', fail);
  });

const decodeHeaderFileName = (rawHeader: string | string[] | undefined) => {
  const raw = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!raw) {
    return 'ticket';
  }
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const sanitized = decoded.replace(/[\r\n"/\\]/g, '_').trim();
  return sanitized || 'ticket';
};

const contentDispositionHeader = (fileName: string): string => {
  const asciiFallback =
    fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'ticket';
  return `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
};

@ApiTags('trip-bookings')
@ApiBearerAuth()
@ApiParam({ name: 'tripId', type: String, example: 'seed-trip' })
@Controller('trips/:tripId/bookings')
@UseGuards(TripAccessGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @ApiOperation({ summary: 'List bookings and tickets for a trip' })
  @ApiOkResponse({ type: [BookingResponseDto] })
  @ApiErrors(401, 404)
  list(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
  ): Promise<BookingResponseDto[]> {
    return this.bookings.list(request.trip!, user.id);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a booking or ticket (all trip members can add their own)',
  })
  @ApiCreatedResponse({ type: BookingResponseDto })
  @ApiErrors(400, 401, 404, 409)
  create(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Body() input: CreateBookingDto,
  ): Promise<BookingResponseDto> {
    return this.bookings.create(request.trip!, user.id, input);
  }

  @Patch(':bookingId')
  @ApiOperation({
    summary:
      'Update a booking (owner/editor can edit group bookings; creator only for private)',
  })
  @ApiOkResponse({ type: BookingResponseDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
    @Body() input: UpdateBookingDto,
  ): Promise<BookingResponseDto> {
    return this.bookings.update(request.trip!, user.id, bookingId, input);
  }

  @Delete(':bookingId')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Delete a booking and its stored attachments (owner/editor or creator)',
  })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async remove(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
  ): Promise<void> {
    await this.bookings.remove(request.trip!, user.id, bookingId);
  }

  @RateLimit('photo-upload')
  @Post(':bookingId/attachments/file')
  @HttpCode(201)
  @ApiOperation({
    summary:
      'Upload and encrypt a PDF/image ticket file before storing it in R2',
  })
  @ApiCreatedResponse({ type: BookingResponseDto })
  @ApiErrors(400, 401, 403, 404, 413, 503)
  async uploadAttachmentFile(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
  ): Promise<BookingResponseDto> {
    const contentTypeHeader = request.headers['content-type'] ?? '';
    const contentType = contentTypeHeader.split(';')[0]?.trim() ?? '';
    const fileName = decodeHeaderFileName(request.headers['x-file-name']);
    const bytes = await readRawBody(request, MAX_BOOKING_FILE_BYTES);
    return this.bookings.uploadAttachmentFile(
      request.trip!,
      user.id,
      bookingId,
      {
        fileName,
        contentType,
        bytes,
      },
    );
  }

  @Get(':bookingId/attachments/:attachmentId/content')
  @ApiOperation({
    summary: 'Decrypt and stream a booking attachment for authorized members',
  })
  @ApiErrors(401, 404, 503)
  async downloadAttachmentContent(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
    @Param('attachmentId') attachmentId: string,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.bookings.downloadAttachmentFile(
      request.trip!,
      user.id,
      bookingId,
      attachmentId,
    );
    response.setHeader('Content-Type', file.contentType);
    response.setHeader(
      'Content-Disposition',
      contentDispositionHeader(file.fileName),
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Length', String(file.bytes.length));
    response.send(file.bytes);
  }

  @RateLimit('photo-upload')
  @Post(':bookingId/attachments/upload')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a presigned R2 upload URL for a PDF/image ticket file',
  })
  @ApiCreatedResponse({ type: BookingAttachmentUploadResponseDto })
  @ApiErrors(400, 401, 403, 404, 503)
  initiateAttachment(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
    @Body() input: InitiateBookingAttachmentDto,
  ): Promise<BookingAttachmentUploadResponseDto> {
    return this.bookings.initiateAttachmentUpload(
      request.trip!,
      user.id,
      bookingId,
      input,
    );
  }

  @Post(':bookingId/attachments/complete')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Verify uploaded ticket file in R2 and attach it to the booking',
  })
  @ApiOkResponse({ type: BookingResponseDto })
  @ApiErrors(400, 401, 403, 404, 409, 503)
  confirmAttachment(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
    @Body() input: ConfirmBookingAttachmentDto,
  ): Promise<BookingResponseDto> {
    return this.bookings.confirmAttachmentUpload(
      request.trip!,
      user.id,
      bookingId,
      input,
    );
  }

  @Get(':bookingId/attachments/:attachmentId/url')
  @ApiOperation({
    summary:
      'Get a short-lived presigned URL to view or download a legacy unencrypted ticket file',
  })
  @ApiOkResponse({ type: BookingAttachmentUrlResponseDto })
  @ApiErrors(400, 401, 404, 503)
  attachmentUrl(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
    @Param('attachmentId') attachmentId: string,
  ): Promise<BookingAttachmentUrlResponseDto> {
    return this.bookings.getAttachmentUrl(
      request.trip!,
      user.id,
      bookingId,
      attachmentId,
    );
  }

  @Delete(':bookingId/attachments/:attachmentId')
  @ApiOperation({ summary: 'Remove an attachment from a booking and R2' })
  @ApiOkResponse({ type: BookingResponseDto })
  @ApiErrors(401, 403, 404)
  removeAttachment(
    @Req() request: AuthenticatedRequest,
    @CurrentUser() user: AuthUser,
    @Param('bookingId') bookingId: string,
    @Param('attachmentId') attachmentId: string,
  ): Promise<BookingResponseDto> {
    return this.bookings.removeAttachment(
      request.trip!,
      user.id,
      bookingId,
      attachmentId,
    );
  }
}
