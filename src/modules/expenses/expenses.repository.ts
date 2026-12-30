import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ExpenseCategory } from '../../shared/enums/expense-category.enum';
import { ExpenseSplitType } from '../../shared/enums/expense-split-type.enum';
import {
  TripExpense,
  TripExpenseDocument,
  TripExpenseSplit,
} from './trip-expense.schema';
import {
  TripSettlement,
  TripSettlementDocument,
} from './trip-settlement.schema';

export type NewTripExpense = {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  currency: string;
  category: ExpenseCategory;
  paidBy: string;
  splitType: ExpenseSplitType;
  splits: TripExpenseSplit[];
  expenseDate: string;
  note: string | null;
  version: number;
  createdBy: string;
};

export type NewTripSettlement = {
  id: string;
  tripId: string;
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  currency: string;
  note: string | null;
  settledAt: Date;
  createdBy: string;
};

@Injectable()
export class ExpensesRepository {
  constructor(
    @InjectModel(TripExpense.name)
    private readonly expenseModel: Model<TripExpenseDocument>,
    @InjectModel(TripSettlement.name)
    private readonly settlementModel: Model<TripSettlementDocument>,
  ) {}

  async listExpenses(tripId: string): Promise<TripExpense[]> {
    return this.expenseModel
      .find({ tripId })
      .sort({ expenseDate: -1, createdAt: -1, id: -1 })
      .lean<TripExpense[]>()
      .exec();
  }

  async findExpense(tripId: string, id: string): Promise<TripExpense | null> {
    return this.expenseModel
      .findOne({ tripId, id })
      .lean<TripExpense | null>()
      .exec();
  }

  async countExpenses(tripId: string): Promise<number> {
    return this.expenseModel.countDocuments({ tripId }).exec();
  }

  async createExpense(input: NewTripExpense): Promise<TripExpense> {
    const created = await this.expenseModel.create(input);
    return created.toObject();
  }

  async updateExpenseWithVersion(
    tripId: string,
    id: string,
    expectedVersion: number,
    update: Record<string, unknown>,
  ): Promise<TripExpense | null> {
    return this.expenseModel
      .findOneAndUpdate(
        { tripId, id, version: expectedVersion },
        { $set: update, $inc: { version: 1 } },
        { new: true },
      )
      .lean<TripExpense | null>()
      .exec();
  }

  async deleteExpense(tripId: string, id: string): Promise<boolean> {
    const result = await this.expenseModel.deleteOne({ tripId, id }).exec();
    return result.deletedCount > 0;
  }

  async listSettlements(tripId: string): Promise<TripSettlement[]> {
    return this.settlementModel
      .find({ tripId })
      .sort({ settledAt: -1, createdAt: -1, id: -1 })
      .lean<TripSettlement[]>()
      .exec();
  }

  async findSettlement(
    tripId: string,
    id: string,
  ): Promise<TripSettlement | null> {
    return this.settlementModel
      .findOne({ tripId, id })
      .lean<TripSettlement | null>()
      .exec();
  }

  async createSettlement(input: NewTripSettlement): Promise<TripSettlement> {
    const created = await this.settlementModel.create(input);
    return created.toObject();
  }

  async deleteSettlement(tripId: string, id: string): Promise<boolean> {
    const result = await this.settlementModel.deleteOne({ tripId, id }).exec();
    return result.deletedCount > 0;
  }
}
