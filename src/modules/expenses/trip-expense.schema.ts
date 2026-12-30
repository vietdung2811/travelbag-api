import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ExpenseCategory } from '../../shared/enums/expense-category.enum';
import { ExpenseSplitType } from '../../shared/enums/expense-split-type.enum';

export type TripExpenseDocument = HydratedDocument<TripExpense>;

@Schema({ _id: false })
export class TripExpenseSplit {
  @Prop({ required: true })
  userId!: string;

  @Prop({ type: Number, required: true })
  amountMinor!: number;

  @Prop({ type: Number, default: null })
  share!: number | null;
}

const TripExpenseSplitSchema = SchemaFactory.createForClass(TripExpenseSplit);

@Schema({ collection: 'trip_expenses', timestamps: true })
export class TripExpense {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({ type: Number, required: true })
  amountMinor!: number;

  @Prop({ type: String, default: 'VND', required: true })
  currency!: string;

  @Prop({
    type: String,
    enum: Object.values(ExpenseCategory),
    default: ExpenseCategory.Other,
    required: true,
  })
  category?: ExpenseCategory;

  @Prop({ required: true })
  paidBy!: string;

  @Prop({
    type: String,
    enum: Object.values(ExpenseSplitType),
    required: true,
  })
  splitType!: ExpenseSplitType;

  @Prop({ type: [TripExpenseSplitSchema], required: true })
  splits!: TripExpenseSplit[];

  @Prop({ required: true })
  expenseDate!: string;

  @Prop({ type: String, default: null })
  note!: string | null;

  @Prop({ type: Number, default: 1, required: true })
  version!: number;

  @Prop({ required: true })
  createdBy!: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const TripExpenseSchema = SchemaFactory.createForClass(TripExpense);
TripExpenseSchema.index({ tripId: 1, id: 1 }, { unique: true });
TripExpenseSchema.index({ tripId: 1, expenseDate: -1, createdAt: -1 });
