import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { ApiErrorFilter } from './common/errors/api-error.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { EtagInterceptor } from './common/interceptors/etag.interceptor';
import { MetricsInterceptor } from './common/interceptors/metrics.interceptor';
import { RequestLoggingInterceptor } from './common/observability/request-logging.interceptor';
import { configuration } from './config/configuration';
import { validateEnv } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { ChecklistsModule } from './modules/checklists/checklists.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { FriendsModule } from './modules/friends/friends.module';
import { HealthModule } from './modules/health/health.module';
import { MetricsModule } from './modules/health/metrics.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PlacesModule } from './modules/places/places.module';
import { ProfileModule } from './modules/profile/profile.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SocialModule } from './modules/social/social.module';
import { TripsModule } from './modules/trips/trips.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        { name: 'trip-sharing', ttl: 60_000, limit: 60 },
        { name: 'photo-upload', ttl: 60_000, limit: 40 },
        { name: 'tracking', ttl: 60_000, limit: 60 },
        { name: 'auth', ttl: 60_000, limit: 20 },
        { name: 'auth-reset', ttl: 900_000, limit: 5 },
        { name: 'places-search', ttl: 60_000, limit: 30 },
        { name: 'places-details', ttl: 60_000, limit: 20 },
        { name: 'places-photo', ttl: 60_000, limit: 60 },
      ],
    }),
    MetricsModule,
    DatabaseModule,
    AuthModule,
    UsersModule,
    MediaModule,
    NotificationsModule,
    PlacesModule,
    TripsModule,
    BookingsModule,
    ChecklistsModule,
    ExpensesModule,
    RealtimeModule,
    ProfileModule,
    FriendsModule,
    SocialModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_FILTER, useClass: ApiErrorFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestLoggingInterceptor },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
    { provide: APP_INTERCEPTOR, useClass: EtagInterceptor },
  ],
})
export class AppModule {}
