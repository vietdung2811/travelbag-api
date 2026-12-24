import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Friendship, FriendshipSchema } from '../friends/friendship.schema';
import { SocialPost, SocialPostSchema } from '../social/social-post.schema';
import { Trip, TripSchema } from '../trips/trip.schema';
import { UsersModule } from '../users/users.module';
import { Notification, NotificationSchema } from './notification.schema';
import { NotificationsController } from './notifications.controller';
import { NotificationsQueue } from './notifications.queue';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';
import { PushDevicesController } from './push-devices.controller';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: Trip.name, schema: TripSchema },
      { name: Friendship.name, schema: FriendshipSchema },
      { name: SocialPost.name, schema: SocialPostSchema },
    ]),
  ],
  controllers: [NotificationsController, PushDevicesController],
  providers: [
    NotificationsRepository,
    NotificationsService,
    NotificationsQueue,
  ],
  exports: [NotificationsService, NotificationsQueue],
})
export class NotificationsModule {}
