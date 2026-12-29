import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { ExpensesController } from './expenses.controller';
import { ExpensesRepository } from './expenses.repository';
import { ExpensesService } from './expenses.service';
import { TripExpense, TripExpenseSchema } from './trip-expense.schema';
import { TripSettlement, TripSettlementSchema } from './trip-settlement.schema';

@Module({
  imports: [
    TripsModule,
    UsersModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: TripExpense.name, schema: TripExpenseSchema },
      { name: TripSettlement.name, schema: TripSettlementSchema },
    ]),
  ],
  controllers: [ExpensesController],
  providers: [ExpensesService, ExpensesRepository, TripAccessGuard],
  exports: [ExpensesRepository, ExpensesService],
})
export class ExpensesModule {}
