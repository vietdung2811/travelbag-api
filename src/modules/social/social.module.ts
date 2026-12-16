import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FriendsModule } from '../friends/friends.module';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlacesModule } from '../places/places.module';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { BehaviorEventsController } from './behavior-events.controller';
import { BehaviorEventsPublisher } from './behavior-events.publisher';
import { BehaviorEventsService } from './behavior-events.service';
import { CommunityItinerariesController } from './community-itineraries.controller';
import { CommunityItinerariesService } from './community-itineraries.service';
import { SocialPost, SocialPostSchema } from './social-post.schema';
import { SocialSafetyController } from './social-safety.controller';
import { SocialSafetyRepository } from './social-safety.repository';
import {
  BlockedAuthor,
  BlockedAuthorSchema,
  SocialReport,
  SocialReportSchema,
} from './social-safety.schema';
import { SocialSafetyService } from './social-safety.service';
import { SocialController } from './social.controller';
import { SocialRepository } from './social.repository';
import { SocialService } from './social.service';

@Module({
  imports: [
    UsersModule,
    MediaModule,
    PlacesModule,
    TripsModule,
    FriendsModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: SocialPost.name, schema: SocialPostSchema },
      { name: BlockedAuthor.name, schema: BlockedAuthorSchema },
      { name: SocialReport.name, schema: SocialReportSchema },
    ]),
  ],
  controllers: [
    SocialController,
    SocialSafetyController,
    CommunityItinerariesController,
    BehaviorEventsController,
  ],
  providers: [
    SocialRepository,
    SocialSafetyRepository,
    BehaviorEventsPublisher,
    SocialService,
    SocialSafetyService,
    CommunityItinerariesService,
    BehaviorEventsService,
  ],
  exports: [
    SocialService,
    SocialRepository,
    SocialSafetyRepository,
    BehaviorEventsPublisher,
  ],
})
export class SocialModule {}
