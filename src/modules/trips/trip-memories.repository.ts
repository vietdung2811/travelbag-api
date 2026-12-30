import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { MemoryKind } from '../../shared/enums/memory-kind.enum';
import { TripMemory, TripMemoryDocument } from './trip-memory.schema';

export type NewTripMemory = {
  id: string;
  tripId: string;
  authorId: string;
  authorName: string;
  kind: MemoryKind;
  stopId: string | null;
  stopName: string | null;
  stopProviderId: string | null;
  stopPlaceId: string | null;
  dayDate: string | null;
  text: string | null;
  collectionId: string | null;
  collectionTitle: string | null;
  photoId: string | null;
  captureLatitude: number | null;
  captureLongitude: number | null;
  captureAccuracy: number | null;
  onSite: boolean | null;
};

@Injectable()
export class TripMemoriesRepository {
  constructor(
    @InjectModel(TripMemory.name)
    private readonly model: Model<TripMemoryDocument>,
  ) {}

  async listByTrip(tripId: string): Promise<TripMemoryDocument[]> {
    return this.model.find({ tripId }).sort({ createdAt: -1 }).exec();
  }

  async findLatestPhotosByTripIds(
    tripIds: string[],
  ): Promise<Map<string, { authorId: string; photoId: string }>> {
    if (tripIds.length === 0) {
      return new Map();
    }

    const rows = await this.model
      .aggregate<{ _id: string; authorId: string; photoId: string }>([
        {
          $match: {
            tripId: { $in: tripIds },
            photoId: { $ne: null },
          },
        },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$tripId',
            authorId: { $first: '$authorId' },
            photoId: { $first: '$photoId' },
          },
        },
      ])
      .exec();

    const latestByTrip = new Map<
      string,
      { authorId: string; photoId: string }
    >();
    for (const row of rows) {
      if (row._id && row.authorId && row.photoId) {
        latestByTrip.set(row._id, {
          authorId: row.authorId,
          photoId: row.photoId,
        });
      }
    }
    return latestByTrip;
  }

  async findOne(
    tripId: string,
    id: string,
  ): Promise<TripMemoryDocument | null> {
    return this.model.findOne({ tripId, id }).exec();
  }

  async countByTrip(tripId: string): Promise<number> {
    return this.model.countDocuments({ tripId }).exec();
  }

  async findQuickCheckin(
    tripId: string,
    authorId: string,
    stopId: string,
  ): Promise<TripMemoryDocument | null> {
    return this.model
      .findOne({
        tripId,
        authorId,
        stopId,
        kind: MemoryKind.Checkin,
        photoId: null,
      })
      .exec();
  }

  async create(input: NewTripMemory): Promise<TripMemoryDocument | null> {
    try {
      return await this.model.create(input);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        return null;
      }
      throw error;
    }
  }

  async deleteOne(tripId: string, id: string): Promise<void> {
    await this.model.deleteOne({ tripId, id }).exec();
  }

  async updateOne(
    tripId: string,
    id: string,
    patch: {
      text?: string | null;
      collectionId?: string | null;
      collectionTitle?: string | null;
    },
  ): Promise<TripMemoryDocument | null> {
    return this.model
      .findOneAndUpdate({ tripId, id }, { $set: patch }, { new: true })
      .exec();
  }

  async deleteByTrip(tripId: string): Promise<void> {
    await this.model.deleteMany({ tripId }).exec();
  }

  async setReaction(
    tripId: string,
    id: string,
    userId: string,
    emoji: string | null,
  ): Promise<void> {
    await this.model
      .updateOne({ tripId, id }, { $pull: { reactions: { userId } } })
      .exec();
    if (emoji !== null) {
      await this.model
        .updateOne({ tripId, id }, { $push: { reactions: { userId, emoji } } })
        .exec();
    }
  }
}
