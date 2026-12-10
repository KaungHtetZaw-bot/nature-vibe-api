import { Module } from '@nestjs/common';
import { NotificationController } from './notification.controller.js';
import { NotificationService } from './notification.service.js';
import { ExpoPushProvider } from './providers/expo-push.provider.js';

@Module({
  controllers: [NotificationController],
  providers: [NotificationService, ExpoPushProvider],
  exports: [NotificationService, ExpoPushProvider],
})
export class NotificationModule {}
