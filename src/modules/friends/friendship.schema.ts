import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type FriendshipDocument = HydratedDocument<Friendship>;

@Schema({ collection: 'friendships', timestamps: true })
export class Friendship {
  @Prop({ required: true, unique: true, index: true })
  pairId!: string;

  @Prop({ required: true, index: true })
  fromId!: string;

  @Prop({ required: true, index: true })
  toId!: string;

  @Prop({ default: false })
  accepted!: boolean;

  @Prop({ required: true })
  revision!: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const FriendshipSchema = SchemaFactory.createForClass(Friendship);
FriendshipSchema.index({ fromId: 1, updatedAt: -1 });
FriendshipSchema.index({ toId: 1, updatedAt: -1 });
