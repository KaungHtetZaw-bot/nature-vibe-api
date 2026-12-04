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
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import { NotificationService } from './notification.service.js';
import { QueryNotificationDto } from './dto/query-notification.dto.js';
import { RegisterDeviceDto } from './dto/register-device.dto.js';
import { UnregisterDeviceDto } from './dto/unregister-device.dto.js';

interface NotificationRequest extends Request {
  user: AuthenticatedUser;
}

@UseGuards(JwtAuthGuard)
@Controller('notification')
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