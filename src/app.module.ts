import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { UserModule } from './users/user.module.js';
import { ConfigModule } from "@nestjs/config"
import { CategoryModule } from './modules/service/category/category.module.js';
import { ServiceModule } from './modules/service/service/service.module.js';
import { ServiceVariantModule } from './modules/service/service-variant/service-variant.module.js';
import { SmsModule } from './sms/sms.module.js';
import { OtpModule } from './otp/otp.module.js';

@Module({
  imports: [AuthModule, UserModule, ConfigModule.forRoot({
    isGlobal: true
  }), CategoryModule, ServiceModule, ServiceVariantModule, SmsModule, OtpModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
