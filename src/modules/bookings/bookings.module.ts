import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { MediaModule } from '../media/media.module';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { BookingCryptoService } from './booking-crypto.service';
import { BookingsController } from './bookings.controller';
import { BookingsRepository } from './bookings.repository';
import { BookingsService } from './bookings.service';
import { TripBooking, TripBookingSchema } from './trip-booking.schema';

@Module({
  imports: [
    TripsModule,
    UsersModule,
    MediaModule,
    MongooseModule.forFeature([
      { name: TripBooking.name, schema: TripBookingSchema },
    ]),
  ],
  controllers: [BookingsController],
  providers: [
    BookingCryptoService,
    BookingsService,
    BookingsRepository,
    TripAccessGuard,
  ],
  exports: [BookingsRepository],
})
export class BookingsModule {}
