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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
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
  UpdateBookingDto,
} from './dto/booking.dto';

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
      'Update a booking (owner/editor can edit any; member can edit own bookings)',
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
      'Get a short-lived presigned URL to view or download a ticket file',
  })
  @ApiOkResponse({ type: BookingAttachmentUrlResponseDto })
  @ApiErrors(401, 404, 503)
  attachmentUrl(
    @Req() request: AuthenticatedRequest,
    @Param('bookingId') bookingId: string,
    @Param('attachmentId') attachmentId: string,
  ): Promise<BookingAttachmentUrlResponseDto> {
    return this.bookings.getAttachmentUrl(
      request.trip!,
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
