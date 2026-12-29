import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ItineraryDay,
  ItineraryDayDocument,
  ItineraryPlace,
} from './itinerary-day.schema';

@Injectable()
export class ItineraryRepository {
  constructor(
    @InjectModel(ItineraryDay.name)
    private readonly model: Model<ItineraryDayDocument>,
  ) {}

  findByTrip(tripId: string): Promise<ItineraryDay[]> {
    return this.model
      .find({ tripId })
      .sort({ dayNumber: 1 })
      .lean<ItineraryDay[]>()
      .exec();
  }

  findByTripIds(tripIds: string[]): Promise<ItineraryDay[]> {
    return this.model
      .find({ tripId: { $in: tripIds } })
      .sort({ dayNumber: 1 })
      .lean<ItineraryDay[]>()
      .exec();
  }

  findDay(tripId: string, dayId: string): Promise<ItineraryDayDocument | null> {
    return this.model.findOne({ tripId, dayId }).exec();
  }

  async hasPlaceId(tripId: string, placeId: string): Promise<boolean> {
    const existing = await this.model
      .exists({ tripId, 'places.id': placeId })
      .exec();
    return existing !== null;
  }

  async replaceDay(
    tripId: string,
    dayId: string,
    payload: { dayNumber: number; date: string; places: ItineraryPlace[] },
  ): Promise<ItineraryDayDocument> {
    const updated = await this.model
      .findOneAndUpdate(
        { tripId, dayId },
        { $set: payload, $inc: { version: 1 } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .exec();
    return updated;
  }

  replacePlaces(
    tripId: string,
    dayId: string,
    expectedVersion: number,
    places: ItineraryPlace[],
  ): Promise<ItineraryDayDocument | null> {
    return this.model
      .findOneAndUpdate(
        { tripId, dayId, version: expectedVersion },
        { $set: { places }, $inc: { version: 1 } },
        { new: true },
      )
      .exec();
  }

  setFinalized(
    tripId: string,
    dayId: string,
    expectedVersion: number,
    payload: {
      isFinalized: boolean;
      finalizedAt: Date | null;
      finalizedBy: string | null;
      finalizedByName: string | null;
    },
  ): Promise<ItineraryDayDocument | null> {
    return this.model
      .findOneAndUpdate(
        { tripId, dayId, version: expectedVersion },
        { $set: payload, $inc: { version: 1 } },
        { new: true },
      )
      .exec();
  }

  async deleteMissing(tripId: string, dayIds: string[]): Promise<void> {
    await this.model.deleteMany({ tripId, dayId: { $nin: dayIds } }).exec();
  }

  async deleteByTrip(tripId: string): Promise<void> {
    await this.model.deleteMany({ tripId }).exec();
  }

  async updateDate(tripId: string, dayId: string, date: string): Promise<void> {
    await this.model.updateOne({ tripId, dayId }, { $set: { date } }).exec();
  }
}
