import {
  Body,
  Controller,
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
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles/roles.guard.js';
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import { BookingAvailabilityService } from './booking-availability.service.js';
import { BookingService } from './booking.service.js';
import { BookingAvailabilityQueryDto } from './dto/availability-query.dto.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { CancelBookingDto, RejectBookingDto } from './dto/lifecycle-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';

interface BookingRequest extends Request {
  user: AuthenticatedUser;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('bookings')
export class BookingController {
  constructor(
    private readonly bookingService: BookingService,
    private readonly availabilityService: BookingAvailabilityService,
  ) {}

  @Post()
  @Roles('customer')
  create(@Req() req: BookingRequest, @Body() dto: CreateBookingDto) {
    return this.bookingService.create(req.user, dto);
  }

  @Get('me')
  @Roles('customer')
  findMine(@Req() req: BookingRequest, @Query() query: QueryBookingDto) {
    return this.bookingService.findMine(req.user.userId, query);
  }

  @Get('availability')
  async availability(@Query() query: BookingAvailabilityQueryDto) {
    const serviceIds = query.serviceId ?? [];
    const variantIds = query.variantId ?? [];

    const durationMinutes =
      serviceIds.length === 0
        ? 0
        : await this.availabilityService.resolveDuration(
            serviceIds.map((serviceId, index) => {
              const variantId = variantIds[index];
              return {
                serviceId,
                ...(variantId ? { variantId } : {}),
              };
            }),
          );

    return this.availabilityService.availableSlots({
      date: query.date,
      stylistId: query.stylistId,
      durationMinutes,
    });
  }

  @Get()
  @Roles('admin', 'staff')
  findAll(@Query() query: QueryBookingDto) {
    return this.bookingService.query(query);
  }

  @Get(':id')
  findOne(@Req() req: BookingRequest, @Param('id', ParseIntPipe) id: number) {
    return this.bookingService.findOne(req.user.userId, req.user.roles, id);
  }

  @Patch(':id/confirm')
  @Roles('admin', 'staff')
  confirm(@Param('id', ParseIntPipe) id: number) {
    return this.bookingService.confirm(id);
  }

  @Patch(':id/reject')
  @Roles('admin', 'staff')
  reject(@Param('id', ParseIntPipe) id: number, @Body() dto: RejectBookingDto) {
    return this.bookingService.reject(id, dto.reason);
  }

  @Patch(':id/cancel')
  cancel(
    @Req() req: BookingRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelBookingDto,
  ) {
    return this.bookingService.cancel(req.user.userId, req.user.roles, id, dto.cancellationReason);
  }

  @Patch(':id/complete')
  @Roles('admin', 'staff')
  complete(@Param('id', ParseIntPipe) id: number) {
    return this.bookingService.complete(id);
  }
}
