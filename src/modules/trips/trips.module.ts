import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { FriendsModule } from '../friends/friends.module';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlacesModule } from '../places/places.module';
import { UsersModule } from '../users/users.module';
import { FriendTripInvitationsController } from './friend-trip-invitations.controller';
import {
  FriendTripInvitation,
  FriendTripInvitationSchema,
} from './friend-trip-invitation.schema';
import { FriendTripInvitationsRepository } from './friend-trip-invitations.repository';
import { FriendTripInvitationsService } from './friend-trip-invitations.service';
import { InvitationsController } from './invitations.controller';
import {
  ItineraryChangeRequest,
  ItineraryChangeRequestSchema,
} from './itinerary-change-request.schema';
import { ItineraryChangeRequestsRepository } from './itinerary-change-requests.repository';
import { ItineraryDay, ItineraryDaySchema } from './itinerary-day.schema';
import {
  ItineraryDayRevision,
  ItineraryDayRevisionSchema,
} from './itinerary-day-revision.schema';
import { ItineraryDaysController } from './itinerary-days.controller';
import { ItineraryProposalsController } from './itinerary-proposals.controller';
import { ItineraryProposalsService } from './itinerary-proposals.service';
import { ItineraryRevisionsRepository } from './itinerary-revisions.repository';
import { ItineraryController } from './itinerary.controller';
import { ItineraryRepository } from './itinerary.repository';
import { ItineraryService } from './itinerary.service';
import { TripSharingController } from './trip-sharing.controller';
import { TripSharingService } from './trip-sharing.service';
import { TripInvitationsController } from './trip-invitations.controller';
import { TripMemoriesController } from './trip-memories.controller';
import { TripPlaceSuggestionsController } from './trip-place-suggestions.controller';
import { TripMemoriesRepository } from './trip-memories.repository';
import { TripMemoriesService } from './trip-memories.service';
import { TripMemory, TripMemorySchema } from './trip-memory.schema';
import { Trip, TripSchema } from './trip.schema';
import { TripsController } from './trips.controller';
import { TripsRepository } from './trips.repository';
import { TripsService } from './trips.service';

@Module({
  imports: [
    UsersModule,
    FriendsModule,
    MediaModule,
    NotificationsModule,
    PlacesModule,
    MongooseModule.forFeature([
      { name: Trip.name, schema: TripSchema },
      { name: ItineraryDay.name, schema: ItineraryDaySchema },
      { name: ItineraryDayRevision.name, schema: ItineraryDayRevisionSchema },
      {
        name: ItineraryChangeRequest.name,
        schema: ItineraryChangeRequestSchema,
      },
      { name: FriendTripInvitation.name, schema: FriendTripInvitationSchema },
      { name: TripMemory.name, schema: TripMemorySchema },
    ]),
  ],
  controllers: [
    TripsController,
    TripSharingController,
    InvitationsController,
    ItineraryController,
    ItineraryDaysController,
    ItineraryProposalsController,
    FriendTripInvitationsController,
    TripInvitationsController,
    TripMemoriesController,
    TripPlaceSuggestionsController,
  ],
  providers: [
    TripsService,
    TripsRepository,
    ItineraryService,
    ItineraryRepository,
    ItineraryRevisionsRepository,
    ItineraryChangeRequestsRepository,
    ItineraryProposalsService,
    TripSharingService,
    FriendTripInvitationsService,
    FriendTripInvitationsRepository,
    TripMemoriesService,
    TripMemoriesRepository,
    TripAccessGuard,
  ],
  exports: [TripsRepository, ItineraryRepository, TripMemoriesRepository],
})
export class TripsModule {}
