import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { BookingStatus } from '../../shared/enums/booking-status.enum';
import { BookingType } from '../../shared/enums/booking-type.enum';
import { BookingVisibility } from '../../shared/enums/booking-visibility.enum';
import {
  TripBooking,
  TripBookingAttachment,
  TripBookingDocument,
} from './trip-booking.schema';

export type NewTripBooking = {
  id: string;
  tripId: string;
  type: BookingType;
  status: BookingStatus;
  visibility: BookingVisibility;
  title: string;
  providerName: string | null;
  confirmationCode: string | null;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  location: string | null;
  referenceUrl: string | null;
  note: string | null;
  attachments: TripBookingAttachment[];
  version: number;
  createdBy: string;
};

@Injectable()
export class BookingsRepository {
  constructor(
    @InjectModel(TripBooking.name)
    private readonly model: Model<TripBookingDocument>,
  ) {}

  async listByTrip(tripId: string): Promise<TripBooking[]> {
    return this.model
      .find({ tripId })
      .sort({ startDate: 1, startTime: 1, createdAt: 1, id: 1 })
      .lean<TripBooking[]>()
      .exec();
  }

  async findOne(tripId: string, id: string): Promise<TripBooking | null> {
    return this.model.findOne({ tripId, id }).lean<TripBooking | null>().exec();
  }

  async countByTrip(tripId: string): Promise<number> {
    return this.model.countDocuments({ tripId }).exec();
  }

  async create(input: NewTripBooking): Promise<TripBooking> {
    const created = await this.model.create(input);
    return created.toObject();
  }

  async updateWithVersion(
    tripId: string,
    id: string,
    expectedVersion: number,
    patch: Record<string, unknown>,
  ): Promise<TripBooking | null> {
    return this.model
      .findOneAndUpdate(
        { tripId, id, version: expectedVersion },
        { $set: patch, $inc: { version: 1 } },
        { new: true },
      )
      .lean<TripBooking | null>()
      .exec();
  }

  async addAttachment(
    tripId: string,
    id: string,
    attachment: TripBookingAttachment,
    maxAttachments: number,
  ): Promise<TripBooking | null> {
    return this.model
      .findOneAndUpdate(
        {
          tripId,
          id,
          [`attachments.${maxAttachments - 1}`]: { $exists: false },
        },
        {
          $push: { attachments: attachment },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean<TripBooking | null>()
      .exec();
  }

  async removeAttachment(
    tripId: string,
    id: string,
    attachmentId: string,
  ): Promise<TripBooking | null> {
    return this.model
      .findOneAndUpdate(
        { tripId, id },
        {
          $pull: { attachments: { id: attachmentId } },
          $inc: { version: 1 },
        },
        { new: true },
      )
      .lean<TripBooking | null>()
      .exec();
  }

  async deleteOne(tripId: string, id: string): Promise<boolean> {
    const result = await this.model.deleteOne({ tripId, id }).exec();
    return result.deletedCount > 0;
  }

  async deleteByTrip(tripId: string): Promise<void> {
    await this.model.deleteMany({ tripId }).exec();
  }
}
