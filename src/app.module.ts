import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { UserModule } from './users/user.module.js';
import { ConfigModule } from "@nestjs/config"
import { CategoryModule } from './modules/service/category/category.module.js';
import { ServiceModule } from './modules/service/service/service.module.js';
import { ServiceVariantModule } from './modules/service/service-variant/service-variant.module.js';

@Module({
  imports: [AuthModule, UserModule, ConfigModule.forRoot({
    isGlobal: true
  }), CategoryModule, ServiceModule, ServiceVariantModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
