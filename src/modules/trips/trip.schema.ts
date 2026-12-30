import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { PlaceProvider } from '../../shared/enums/place-provider.enum';
import { TripRole } from '../../shared/enums/trip-role.enum';
import { TripStatus } from '../../shared/enums/trip-status.enum';

export type TripDocument = Omit<HydratedDocument<Trip>, 'id'> & { id: string };

@Schema({ _id: false })
export class TripMember {
  @Prop({ required: true })
  userId!: string;

  @Prop({
    type: String,
    enum: Object.values(TripRole),
    default: TripRole.Member,
  })
  role!: TripRole;

  @Prop({ type: Date, default: Date.now })
  joinedAt!: Date;
}

export const TripMemberSchema = SchemaFactory.createForClass(TripMember);

@Schema({ _id: false })
export class TripInvitation {
  @Prop({ required: true })
  tokenHash!: string;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const TripInvitationSchema =
  SchemaFactory.createForClass(TripInvitation);

@Schema({ _id: false })
export class TripDestination {
  @Prop({
    type: String,
    enum: Object.values(PlaceProvider),
    default: PlaceProvider.Google,
  })
  provider!: PlaceProvider;

  @Prop({ required: true })
  providerPlaceId!: string;

  @Prop({ type: String, default: null })
  placeId!: string | null;
}

export const TripDestinationSchema =
  SchemaFactory.createForClass(TripDestination);

@Schema({ timestamps: true, collection: 'trips' })
export class Trip {
  @Prop({ required: true, unique: true, index: true })
  id!: string;

  @Prop({ required: true, index: true })
  ownerId!: string;

  @Prop({ type: [TripMemberSchema], default: [] })
  members!: TripMember[];

  @Prop({ type: TripInvitationSchema, default: null })
  invitation!: TripInvitation | null;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  startDate!: string;

  @Prop({ required: true })
  numberOfDays!: number;

  @Prop({ type: [TripDestinationSchema], default: [] })
  destinations!: TripDestination[];

  @Prop({ type: String, default: null })
  note!: string | null;

  @Prop({ type: Boolean, default: false })
  requireApproval?: boolean;

  @Prop({ type: Number, default: null })
  budgetMinor?: number | null;

  @Prop({
    type: String,
    enum: Object.values(TripStatus),
    default: TripStatus.Draft,
  })
  status!: TripStatus;

  @Prop({ type: Date, default: null })
  startedAt!: Date | null;

  @Prop({ type: Date, default: null })
  completedAt!: Date | null;

  @Prop({ required: true, default: 1 })
  version!: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export const TripSchema = SchemaFactory.createForClass(Trip);
TripSchema.index({ 'members.userId': 1 });
TripSchema.index({ ownerId: 1, updatedAt: -1 });
TripSchema.index({ 'invitation.tokenHash': 1 });
