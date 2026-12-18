import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ChecklistCategory } from '../../shared/enums/checklist-category.enum';
import { ChecklistItem, ChecklistItemDocument } from './checklist-item.schema';

export type NewChecklistItem = {
  id: string;
  tripId: string;
  title: string;
  category: ChecklistCategory;
  quantity: number;
  assigneeId: string | null;
  checked: boolean;
  checkedBy: string | null;
  checkedAt: Date | null;
  version: number;
  createdBy: string;
};

@Injectable()
export class ChecklistsRepository {
  constructor(
    @InjectModel(ChecklistItem.name)
    private readonly model: Model<ChecklistItemDocument>,
  ) {}

  async listByTrip(tripId: string): Promise<ChecklistItem[]> {
    return this.model
      .find({ tripId })
      .sort({ createdAt: 1, id: 1 })
      .lean<ChecklistItem[]>()
      .exec();
  }

  async findOne(tripId: string, id: string): Promise<ChecklistItem | null> {
    return this.model
      .findOne({ tripId, id })
      .lean<ChecklistItem | null>()
      .exec();
  }

  async countByTrip(tripId: string): Promise<number> {
    return this.model.countDocuments({ tripId }).exec();
  }

  async create(input: NewChecklistItem): Promise<ChecklistItem> {
    const created = await this.model.create(input);
    return created.toObject();
  }

  async updateWithVersion(
    tripId: string,
    id: string,
    expectedVersion: number,
    update: Record<string, unknown>,
  ): Promise<ChecklistItem | null> {
    return this.model
      .findOneAndUpdate(
        { tripId, id, version: expectedVersion },
        { $set: update, $inc: { version: 1 } },
        { new: true },
      )
      .lean<ChecklistItem | null>()
      .exec();
  }

  async deleteOne(tripId: string, id: string): Promise<boolean> {
    const result = await this.model.deleteOne({ tripId, id }).exec();
    return result.deletedCount > 0;
  }
}
