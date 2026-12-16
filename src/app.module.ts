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
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { UploadModule } from './modules/upload/upload.module.js';
import { BookingModule } from './modules/booking/booking.module.js';
import { NotificationModule } from './modules/notifications/notification.module.js';


@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true
    }), 
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/uploads',
      serveStaticOptions: {
        // Defence in depth: uploaded bytes always match their stored extension,
        // and nosniff stops browsers from second-guessing the content type.
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
        },
      },
    }),
    // Admin bookings panel — plain static files (admin/index.html), no build
    // step. The page itself is public; every API call it makes requires a
    // JWT, so an admin/staff login is the only way to see any data.
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'admin'),
      serveRoot: '/admin',
      serveStaticOptions: {
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Referrer-Policy', 'same-origin');
        },
      },
    }),
    AuthModule, 
    UserModule, 
    CategoryModule, 
    ServiceModule, 
    ServiceVariantModule, 
    SmsModule, 
    OtpModule, 
    UploadModule, BookingModule, NotificationModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
