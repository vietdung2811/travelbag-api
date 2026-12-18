import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TripSettlementDocument = HydratedDocument<TripSettlement>;

@Schema({ collection: 'trip_settlements', timestamps: true })
export class TripSettlement {
  @Prop({ required: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  fromUserId!: string;

  @Prop({ required: true })
  toUserId!: string;

  @Prop({ type: Number, required: true })
  amountMinor!: number;

  @Prop({ type: String, default: 'VND', required: true })
  currency!: string;

  @Prop({ type: String, default: null })
  note!: string | null;

  @Prop({ type: Date, required: true })
  settledAt!: Date;

  @Prop({ required: true })
  createdBy!: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const TripSettlementSchema =
  SchemaFactory.createForClass(TripSettlement);
TripSettlementSchema.index({ tripId: 1, id: 1 }, { unique: true });
TripSettlementSchema.index({ tripId: 1, settledAt: -1, createdAt: -1 });
