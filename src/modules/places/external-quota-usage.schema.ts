import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ExternalQuotaUsageDocument = HydratedDocument<ExternalQuotaUsage>;

@Schema({ timestamps: true, collection: 'external_quota_usage' })
export class ExternalQuotaUsage {
  @Prop({ required: true })
  dateKey!: string;

  @Prop({ required: true })
  endpoint!: string;

  @Prop({ required: true, default: 0 })
  count!: number;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const ExternalQuotaUsageSchema =
  SchemaFactory.createForClass(ExternalQuotaUsage);
ExternalQuotaUsageSchema.index({ dateKey: 1, endpoint: 1 }, { unique: true });
ExternalQuotaUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
