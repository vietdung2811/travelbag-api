import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ItineraryPlace } from './itinerary-day.schema';
import {
  ItineraryDayRevision,
  ItineraryDayRevisionDocument,
  ItineraryRevisionAction,
} from './itinerary-day-revision.schema';

export type CreateRevisionInput = {
  tripId: string;
  dayId: string;
  version: number;
  action: ItineraryRevisionAction;
  actorId: string | null;
  actorName: string;
  summary: string;
  details: Record<string, unknown> | null;
  snapshotPlaces: ItineraryPlace[];
};

@Injectable()
export class ItineraryRevisionsRepository {
  constructor(
    @InjectModel(ItineraryDayRevision.name)
    private readonly model: Model<ItineraryDayRevisionDocument>,
  ) {}

  async create(
    entry: CreateRevisionInput,
  ): Promise<ItineraryDayRevisionDocument> {
    return this.model.create(entry);
  }

  async findPage(
    tripId: string,
    dayId: string,
    page: number,
    limit: number,
  ): Promise<{ items: ItineraryDayRevisionDocument[]; total: number }> {
    const filter = { tripId, dayId };
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort({ version: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }

  findByVersion(
    tripId: string,
    dayId: string,
    version: number,
  ): Promise<ItineraryDayRevisionDocument | null> {
    return this.model
      .findOne({ tripId, dayId, version })
      .sort({ createdAt: -1 })
      .exec();
  }

  async deleteByTrip(tripId: string): Promise<void> {
    await this.model.deleteMany({ tripId }).exec();
  }
}
