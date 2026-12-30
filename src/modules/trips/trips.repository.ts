import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Trip, TripDocument } from './trip.schema';
import { TripRole } from '../../shared/enums/trip-role.enum';

export type NewTrip = {
  id: string;
  ownerId: string;
  name: string;
  startDate: string;
  numberOfDays: number;
  members: Trip['members'];
  destinations: Trip['destinations'];
  note: string | null;
  requireApproval?: boolean;
  budgetMinor?: number | null;
  status: Trip['status'];
  version: number;
};

@Injectable()
export class TripsRepository {
  constructor(
    @InjectModel(Trip.name) private readonly model: Model<TripDocument>,
  ) {}

  async listForUser(userId: string): Promise<Trip[]> {
    return this.model
      .find({ $or: [{ ownerId: userId }, { 'members.userId': userId }] })
      .sort({ updatedAt: -1 })
      .lean<Trip[]>()
      .exec();
  }

  async findVisible(userId: string, id: string): Promise<Trip | null> {
    return this.model
      .findOne({ id, $or: [{ ownerId: userId }, { 'members.userId': userId }] })
      .lean<Trip | null>()
      .exec();
  }

  async findById(id: string): Promise<TripDocument | null> {
    return this.model.findOne({ id }).exec();
  }

  async findByInvitationTokenHash(
    tokenHash: string,
  ): Promise<TripDocument | null> {
    return this.model.findOne({ 'invitation.tokenHash': tokenHash }).exec();
  }

  async exists(id: string): Promise<boolean> {
    return (await this.model.exists({ id })) !== null;
  }

  async create(input: NewTrip): Promise<TripDocument> {
    return this.model.create(input);
  }

  async updateWithVersion(
    id: string,
    expectedVersion: number,
    update: Record<string, unknown>,
  ): Promise<TripDocument | null> {
    return this.model
      .findOneAndUpdate(
        { id, version: expectedVersion },
        { $set: update, $inc: { version: 1 } },
        { new: true },
      )
      .exec();
  }

  async deleteWithVersion(
    id: string,
    ownerId: string,
    expectedVersion: number,
  ): Promise<TripDocument | null> {
    return this.model
      .findOneAndDelete({ id, ownerId, version: expectedVersion })
      .exec();
  }

  roleOf(trip: Trip, userId: string): TripRole | null {
    if (trip.ownerId === userId) {
      return TripRole.Owner;
    }
    return (
      trip.members.find((member) => member.userId === userId)?.role ?? null
    );
  }
}
