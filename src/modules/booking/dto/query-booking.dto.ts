import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
} from 'class-validator';
import { BOOKING_STATUSES, type BookingStatusValue } from '../booking-status.js';

export class QueryBookingDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  customerId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  staffId?: number;

  @IsOptional()
  @IsIn([...BOOKING_STATUSES])
  status?: BookingStatusValue;

  /** Inclusive lower bound on `startAt` (ISO 8601). */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** Inclusive upper bound on `startAt` (ISO 8601). */
  @IsOptional()
  @IsDateString()
  to?: string;
}
