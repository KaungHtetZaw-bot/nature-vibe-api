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
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles/roles.guard.js';
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import { BookingService } from './booking.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';

interface BookingRequest extends Request {
  user: AuthenticatedUser;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('booking')
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  @Post()
  create(
    @Req() req: BookingRequest,
    @Body() createBookingDto: CreateBookingDto,
  ) {
    // Bookings are always made for the authenticated user.
    return this.bookingService.create(createBookingDto, req.user.userId);
  }

  @Get()
  findAll(@Req() req: BookingRequest, @Query() query: QueryBookingDto) {
    return this.bookingService.findAll(query, req.user);
  }

  @Get(':id')
  findOne(@Req() req: BookingRequest, @Param('id', ParseIntPipe) id: number) {
    return this.bookingService.findOne(id, req.user);
  }

  @Patch(':id/status')
  @Roles('staff', 'admin')
  updateStatus(
    @Req() req: BookingRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() updateBookingDto: UpdateBookingDto,
  ) {
    return this.bookingService.updateStatus(id, updateBookingDto, req.user);
  }

  @Post(':id/cancel')
  cancel(@Req() req: BookingRequest, @Param('id', ParseIntPipe) id: number) {
    return this.bookingService.cancel(id, req.user);
  }

  @Delete(':id')
  @Roles('admin')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.bookingService.remove(id);
  }
}
