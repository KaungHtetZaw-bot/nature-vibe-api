import { Module } from '@nestjs/common';
import { NotificationModule } from '../notifications/notification.module.js';
import { BookingAvailabilityService } from './booking-availability.service.js';
import { BookingController } from './booking.controller.js';
import { BookingService } from './booking.service.js';

@Module({
  imports: [NotificationModule],
  controllers: [BookingController],
  providers: [BookingService, BookingAvailabilityService],
  exports: [BookingService],
})
export class BookingModule {}
