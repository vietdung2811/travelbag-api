import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { RealtimeEventsService } from './realtime.events';
import { RealtimeGateway } from './realtime.gateway';

@Global()
@Module({
  imports: [JwtModule.register({}), TripsModule, UsersModule],
  providers: [RealtimeEventsService, RealtimeGateway],
  exports: [RealtimeEventsService],
})
export class RealtimeModule {}
