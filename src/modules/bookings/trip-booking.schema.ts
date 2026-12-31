import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { BookingStatus } from '../../shared/enums/booking-status.enum';
import { BookingType } from '../../shared/enums/booking-type.enum';
import { BookingVisibility } from '../../shared/enums/booking-visibility.enum';

export type TripBookingDocument = HydratedDocument<TripBooking>;

@Schema({ _id: false })
export class TripBookingAttachment {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true })
  key!: string;

  @Prop({ required: true })
  fileName!: string;

  @Prop({ required: true })
  contentType!: string;

  @Prop({ type: Number, required: true })
  sizeBytes!: number;

  @Prop({ type: Boolean, default: false })
  encrypted?: boolean;

  @Prop({ required: true })
  uploadedBy!: string;

  @Prop({ type: Date, default: Date.now, required: true })
  uploadedAt!: Date;
}

const TripBookingAttachmentSchema = SchemaFactory.createForClass(
  TripBookingAttachment,
);

@Schema({ collection: 'trip_bookings', timestamps: true })
export class TripBooking {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({
    type: String,
    enum: Object.values(BookingType),
    default: BookingType.Other,
    required: true,
  })
  type!: BookingType;

  @Prop({
    type: String,
    enum: Object.values(BookingStatus),
    default: BookingStatus.Confirmed,
    required: true,
  })
  status!: BookingStatus;

  @Prop({
    type: String,
    enum: Object.values(BookingVisibility),
    default: BookingVisibility.Group,
    required: true,
  })
  visibility?: BookingVisibility;

  @Prop({ required: true })
  title!: string;

  @Prop({ type: String, default: null })
  providerName!: string | null;

  @Prop({ type: String, default: null })
  confirmationCode!: string | null;

  @Prop({ type: String, default: null })
  startDate!: string | null;

  @Prop({ type: String, default: null })
  startTime!: string | null;

  @Prop({ type: String, default: null })
  endDate!: string | null;

  @Prop({ type: String, default: null })
  endTime!: string | null;

  @Prop({ type: String, default: null })
  location!: string | null;

  @Prop({ type: String, default: null })
  referenceUrl!: string | null;

  @Prop({ type: String, default: null })
  note!: string | null;

  @Prop({ type: [TripBookingAttachmentSchema], default: [] })
  attachments!: TripBookingAttachment[];

  @Prop({ type: Number, default: 1, required: true })
  version!: number;

  @Prop({ required: true })
  createdBy!: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const TripBookingSchema = SchemaFactory.createForClass(TripBooking);
TripBookingSchema.index({ tripId: 1, id: 1 }, { unique: true });
TripBookingSchema.index({
  tripId: 1,
  startDate: 1,
  startTime: 1,
  createdAt: 1,
});
