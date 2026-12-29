import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export enum NotificationKind {
  FriendRequest = 'friend_request',
  FriendAccepted = 'friend_accepted',
  TripInvitation = 'trip_invitation',
  MemoryReaction = 'memory_reaction',
  FriendCheckin = 'friend_checkin',
  PostLike = 'post_like',
  PostComment = 'post_comment',
  PostSave = 'post_save',
  ItineraryCopy = 'itinerary_copy',
  ChecklistAssigned = 'checklist_assigned',
  ItineraryDayFinalized = 'itinerary_day_finalized',
  TripExpenseAdded = 'trip_expense_added',
  TripPhotoAdded = 'trip_photo_added',
  ChangeRequestCreated = 'change_request_created',
  ChangeRequestApproved = 'change_request_approved',
  ChangeRequestRejected = 'change_request_rejected',
}

export type NotificationDocument = HydratedDocument<Notification>;

@Schema({
  collection: 'notifications',
  timestamps: { createdAt: true, updatedAt: false },
})
export class Notification {
  @Prop({ required: true, unique: true, index: true })
  eventId!: string;

  @Prop({ required: true })
  recipientId!: string;

  @Prop({ required: true })
  actorId!: string;

  @Prop({
    type: String,
    enum: Object.values(NotificationKind),
    required: true,
  })
  kind!: NotificationKind;

  @Prop({ type: String, default: null })
  tripId!: string | null;

  @Prop({ type: String, default: null })
  postId!: string | null;

  @Prop({ type: String, default: null })
  title!: string | null;

  @Prop({ required: true })
  order!: number;

  @Prop({ type: Date, default: null })
  readAt!: Date | null;

  createdAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ recipientId: 1, order: -1, _id: -1 });
NotificationSchema.index({ recipientId: 1, readAt: 1 });
