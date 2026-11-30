import { Module } from '@nestjs/common';
import { SmsService } from './sms.service.js';
import { DevSmsProvider } from './providers/dev-sms.provider.js';

@Module({
  providers: [SmsService,DevSmsProvider],
  exports:[SmsService]
})
export class SmsModule {}
