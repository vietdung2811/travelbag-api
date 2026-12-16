import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { Friendship, FriendshipSchema } from './friendship.schema';
import { FriendsController } from './friends.controller';
import { FriendsRepository } from './friends.repository';
import { FriendsService } from './friends.service';

@Module({
  imports: [
    UsersModule,
    MediaModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Friendship.name, schema: FriendshipSchema },
    ]),
  ],
  controllers: [FriendsController],
  providers: [FriendsService, FriendsRepository],
  exports: [FriendsRepository],
})
export class FriendsModule {}
