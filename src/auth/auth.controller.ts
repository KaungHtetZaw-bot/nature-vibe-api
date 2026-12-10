import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokenDto } from './dto/refresh-token.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth/jwt-auth.guard.js';
import { RefreshTokenGuard } from './guards/jwt-auth/refresh-token.guard.js';
import { OtpService } from '../otp/otp.service.js';
import { RequestOtpDto } from '../otp/dto/request-otp.dto.js';
import { VerifyOtpDto } from '../otp/dto/verify-otp.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ChangePhoneRequestDto } from './dto/change-phone-request.dto.js';
import { ChangePhoneVerifyDto } from './dto/change-phone-verify.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';

interface AuthenticatedRequest extends Request {
  user: { userId: number; email: string; roles: string[] };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService,private readonly otpService:OtpService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  // @Post('test-otp')
  // testOtp(@Body('phone') phone: string) {
  //   return this.otpService.generate(phone);
  // }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Post('phone/request-otp')
  requestOtp(@Body() dto: RequestOtpDto) {
    return this.authService.requestPhoneVerification(dto.phone);
  }

  @Post('phone/verify-otp')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyPhone(dto.phone, dto.code);
  }

  @Post('forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.phone);
  }

  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Post('phone/change/request-otp')
  requestPhoneChange(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePhoneRequestDto,
  ) {
    return this.authService.requestPhoneChange(req.user.userId, dto.newPhone);
  }

  @UseGuards(JwtAuthGuard)
  @Post('phone/change/verify-otp')
  changePhone(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePhoneVerifyDto,
  ) {
    return this.authService.changePhone(
      req.user.userId,
      dto.newPhone,
      dto.code,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('password/change')
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(req.user.userId, dto);
  }

  @UseGuards(RefreshTokenGuard)
  @Post('refresh')
  refresh(@Req() req: AuthenticatedRequest, @Body() dto: RefreshTokenDto) {
    return this.authService.refreshTokens(req.user.userId, dto.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: AuthenticatedRequest) {
    return this.authService.me(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  logout(@Req() req: AuthenticatedRequest) {
    return this.authService.logout(req.user.userId);
  }
}
