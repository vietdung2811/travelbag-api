import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ChecklistCategory } from '../../shared/enums/checklist-category.enum';

export type ChecklistItemDocument = HydratedDocument<ChecklistItem>;

@Schema({ collection: 'trip_checklist_items', timestamps: true })
export class ChecklistItem {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  title!: string;

  @Prop({
    type: String,
    enum: Object.values(ChecklistCategory),
    default: ChecklistCategory.Other,
    required: true,
  })
  category!: ChecklistCategory;

  @Prop({ type: Number, default: 1, required: true })
  quantity!: number;

  @Prop({ type: String, default: null })
  assigneeId!: string | null;

  @Prop({ type: Boolean, default: false, required: true })
  checked!: boolean;

  @Prop({ type: String, default: null })
  checkedBy!: string | null;

  @Prop({ type: Date, default: null })
  checkedAt!: Date | null;

  @Prop({ type: Number, default: 1, required: true })
  version!: number;

  @Prop({ required: true })
  createdBy!: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ChecklistItemSchema = SchemaFactory.createForClass(ChecklistItem);
ChecklistItemSchema.index({ tripId: 1, id: 1 }, { unique: true });
ChecklistItemSchema.index({ tripId: 1, category: 1, createdAt: 1 });
