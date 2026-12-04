import { Module } from '@nestjs/common';
import { NotificationController } from './notification.controller.js';
import { NotificationService } from './notification.service.js';
import { FcmProvider } from './providers/fcm.provider.js';

@Module({
  controllers: [NotificationController],
  providers: [NotificationService, FcmProvider],
  exports: [NotificationService, FcmProvider],
})
export class NotificationModule {}