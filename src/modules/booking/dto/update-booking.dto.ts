import { IsIn } from 'class-validator';
import { BOOKING_STATUSES, type BookingStatusValue } from '../booking-status.js';

export class UpdateBookingDto {
  /** Target status of the transition; must be reachable from the current one. */
  @IsIn([...BOOKING_STATUSES])
  status: BookingStatusValue;
}
