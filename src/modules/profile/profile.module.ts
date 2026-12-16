import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { PlacesModule } from '../places/places.module';
import { SocialModule } from '../social/social.module';
import { UsersModule } from '../users/users.module';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { PublicProfilesController } from './public-profiles.controller';

@Module({
  imports: [UsersModule, MediaModule, PlacesModule, SocialModule],
  controllers: [ProfileController, PublicProfilesController],
  providers: [ProfileService],
})
export class ProfileModule {}
