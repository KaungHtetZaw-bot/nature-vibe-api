import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { UserModule } from '../users/user.module.js';
import { JwtModule } from '@nestjs/jwt';
import type { StringValue } from 'ms';
import { JwtStrategy } from './strategies/jwt/jwt.strategy.js';
import { JwtRefreshStrategy } from './strategies/jwt/jwt-refresh.strategy.js';
import { SmsModule } from '../sms/sms.module.js';
import { OtpService } from '../otp/otp.service.js';

@Module({
  imports: [
    UserModule,
    SmsModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET,
      signOptions: {
        expiresIn: (process.env.JWT_EXPIRES_IN ?? '15m') as StringValue,
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, JwtRefreshStrategy,OtpService],
})
export class AuthModule {}
