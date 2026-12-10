import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles/roles.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import { NotificationService } from './notification.service.js';
import { QueryNotificationDto } from './dto/query-notification.dto.js';
import { RegisterDeviceDto } from './dto/register-device.dto.js';
import { UnregisterDeviceDto } from './dto/unregister-device.dto.js';
import { TestPushDto } from './dto/test-push.dto.js';
import { SendPushDto } from './dto/send-push.dto.js';

interface NotificationRequest extends Request {
  user: AuthenticatedUser;
}

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Post('devices')
  registerDevice(
    @Req() req: NotificationRequest,
    @Body() dto: RegisterDeviceDto,
  ) {
    return this.notificationService.registerDevice(
      req.user.userId,
      dto,
    );
  }

  @Delete('devices')
  unregisterDevice(
    @Req() req: NotificationRequest,
    @Body() dto: UnregisterDeviceDto,
  ) {
    return this.notificationService.unregisterDevice(
      req.user.userId,
      dto.token,
    );
  }

  /** Sends a test push to one of the caller's own registered devices. */
  @Post('test')
  testPush(@Req() req: NotificationRequest, @Body() dto: TestPushDto) {
    return this.notificationService.testPushNotification(
      req.user.userId,
      dto.token,
    );
  }

  /**
   * Generic send: raises a GENERAL in-app notification for `userId` and
   * pushes to their devices. Admin only — it can message any user.
   */
  @UseGuards(RolesGuard)
  @Roles('admin')
  @Post('push')
  sendPush(@Body() dto: SendPushDto) {
    return this.notificationService.sendPush(dto);
  }

  @Get()
  findAll(
    @Req() req: NotificationRequest,
    @Query() query: QueryNotificationDto,
  ) {
    return this.notificationService.findAll(query, req.user);
  }

  @Get('unread-count')
  unreadCount(@Req() req: NotificationRequest) {
    return this.notificationService.unreadCount(req.user);
  }

  @Patch('read-all')
  markAllRead(@Req() req: NotificationRequest) {
    return this.notificationService.markAllRead(req.user);
  }

  @Patch(':id/read')
  markRead(
    @Req() req: NotificationRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notificationService.markRead(id, req.user);
  }

  @Delete(':id')
  remove(
    @Req() req: NotificationRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notificationService.remove(id, req.user);
  }
}