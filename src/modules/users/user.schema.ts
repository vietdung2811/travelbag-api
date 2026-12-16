import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ required: true, trim: true, lowercase: true })
  email!: string;

  @Prop({ required: true, unique: true, index: true })
  normalizedEmail!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ type: String, default: null })
  displayName!: string | null;

  @Prop({ type: String, default: null })
  bio!: string | null;

  @Prop({ type: String, default: null })
  hometown!: string | null;

  @Prop({ type: String, default: null })
  hometownPlaceId!: string | null;

  @Prop({ type: String, default: null })
  birthday!: string | null;

  @Prop({ type: String, default: null })
  avatarPhotoId!: string | null;

  @Prop({ type: Number, default: 0 })
  profileVersion!: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
