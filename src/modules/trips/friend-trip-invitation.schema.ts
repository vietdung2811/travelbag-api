import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type FriendTripInvitationDocument = Omit<
  HydratedDocument<FriendTripInvitation>,
  'id'
> & { id: string };

@Schema({ collection: 'friend_trip_invitations', timestamps: true })
export class FriendTripInvitation {
  @Prop({ required: true, unique: true, index: true })
  id!: string;

  @Prop({ required: true, index: true })
  tripId!: string;

  @Prop({ required: true })
  senderId!: string;

  @Prop({ required: true })
  recipientId!: string;

  @Prop({ required: true })
  expiresAt!: Date;

  @Prop({ default: false })
  accepted!: boolean;

  @Prop({ required: true })
  round!: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const FriendTripInvitationSchema =
  SchemaFactory.createForClass(FriendTripInvitation);

FriendTripInvitationSchema.index({ recipientId: 1, createdAt: -1 });
