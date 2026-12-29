import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  ChangeRequestAction,
  ChangeRequestStatus,
  ChangeRequestVote,
  ItineraryChangeRequest,
  ItineraryChangeRequestDocument,
} from './itinerary-change-request.schema';

export type NewChangeRequest = {
  id: string;
  tripId: string;
  dayId: string;
  dayNumber: number;
  proposerId: string;
  proposerName: string;
  action: ChangeRequestAction;
  summary: string;
  reason: string | null;
  payload: Record<string, unknown>;
  baseVersion: number;
};

@Injectable()
export class ItineraryChangeRequestsRepository {
  constructor(
    @InjectModel(ItineraryChangeRequest.name)
    private readonly model: Model<ItineraryChangeRequestDocument>,
  ) {}

  create(entry: NewChangeRequest): Promise<ItineraryChangeRequestDocument> {
    return this.model.create(entry);
  }

  listByDay(
    tripId: string,
    dayId: string,
    status?: ChangeRequestStatus,
  ): Promise<ItineraryChangeRequestDocument[]> {
    const filter: Record<string, unknown> = { tripId, dayId };
    if (status) {
      filter.status = status;
    }
    return this.model.find(filter).sort({ createdAt: -1 }).limit(100).exec();
  }

  findOne(
    tripId: string,
    dayId: string,
    id: string,
  ): Promise<ItineraryChangeRequestDocument | null> {
    return this.model.findOne({ tripId, dayId, id }).exec();
  }

  findPendingByProposer(
    tripId: string,
    dayId: string,
    proposerId: string,
  ): Promise<ItineraryChangeRequestDocument[]> {
    return this.model
      .find({
        tripId,
        dayId,
        proposerId,
        status: ChangeRequestStatus.Pending,
      })
      .exec();
  }

  async deleteByIds(
    tripId: string,
    dayId: string,
    ids: string[],
  ): Promise<number> {
    if (ids.length === 0) {
      return 0;
    }
    const result = await this.model
      .deleteMany({
        tripId,
        dayId,
        id: { $in: ids },
        status: ChangeRequestStatus.Pending,
      })
      .exec();
    return result.deletedCount ?? 0;
  }

  async setVote(
    tripId: string,
    dayId: string,
    id: string,
    userId: string,
    vote: ChangeRequestVote | null,
  ): Promise<ItineraryChangeRequestDocument | null> {
    await this.model
      .updateOne({ tripId, dayId, id }, { $pull: { votes: { userId } } })
      .exec();
    if (vote) {
      return this.model
        .findOneAndUpdate(
          { tripId, dayId, id },
          { $push: { votes: vote } },
          { new: true },
        )
        .exec();
    }
    return this.model.findOne({ tripId, dayId, id }).exec();
  }

  updateStatus(
    tripId: string,
    dayId: string,
    id: string,
    patch: {
      status: ChangeRequestStatus;
      reviewedBy?: string | null;
      reviewedByName?: string | null;
      reviewNote?: string | null;
      reviewedAt?: Date | null;
    },
  ): Promise<ItineraryChangeRequestDocument | null> {
    return this.model
      .findOneAndUpdate(
        { tripId, dayId, id, status: ChangeRequestStatus.Pending },
        { $set: patch },
        { new: true },
      )
      .exec();
  }

  async deleteByTrip(tripId: string): Promise<void> {
    await this.model.deleteMany({ tripId }).exec();
  }
}
