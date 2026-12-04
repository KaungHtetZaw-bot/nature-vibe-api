/** Every value the `Booking.status` column accepts (contract valueSet `BookingStatus`). */
export const BOOKING_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;

export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];

/** Statuses that occupy a staff member's time slot. */
export const ACTIVE_BOOKING_STATUSES: BookingStatusValue[] = [
  'PENDING',
  'CONFIRMED',
];

/** Allowed transitions from each status; terminal statuses have none. */
export const BOOKING_STATUS_TRANSITIONS: Record<
  BookingStatusValue,
  BookingStatusValue[]
> = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};
