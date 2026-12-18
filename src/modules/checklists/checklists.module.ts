import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TripAccessGuard } from '../../common/guards/trip-access.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { TripsModule } from '../trips/trips.module';
import { UsersModule } from '../users/users.module';
import { ChecklistItem, ChecklistItemSchema } from './checklist-item.schema';
import { ChecklistsController } from './checklists.controller';
import { ChecklistsRepository } from './checklists.repository';
import { ChecklistsService } from './checklists.service';

@Module({
  imports: [
    TripsModule,
    UsersModule,
    NotificationsModule,
    MongooseModule.forFeature([
      { name: ChecklistItem.name, schema: ChecklistItemSchema },
    ]),
  ],
  controllers: [ChecklistsController],
  providers: [ChecklistsService, ChecklistsRepository, TripAccessGuard],
  exports: [ChecklistsRepository, ChecklistsService],
})
export class ChecklistsModule {}
