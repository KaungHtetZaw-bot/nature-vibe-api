import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  Max,
  Min,
} from 'class-validator';
import { BOOKING_STATUSES, type BookingStatusValue } from '../booking-status.js';

/** `GET /bookings` — Admin/Staff list with filters. */
export class QueryBookingDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @IsIn(BOOKING_STATUSES as readonly string[])
  status?: BookingStatusValue;

  /** StylistProfile id. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  stylistId?: number;

  /** CustomerProfile id. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  customerId?: number;

  /** Inclusive lower bound on `startsAt` (ISO date). */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** Inclusive upper bound on `startsAt` (ISO date). */
  @IsOptional()
  @IsDateString()
  to?: string;
}
