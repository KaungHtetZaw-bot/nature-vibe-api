/**
 * Every value the `Booking.status` column accepts (contract valueSet `BookingStatus`).
 *
 * `NO_SHOW` predates `REJECTED`: V1 keeps it in the enum but never sets it, so
 * nothing that already stored one breaks. Confirm/reject remain PENDING-only.
 */
export const BOOKING_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
  'NO_SHOW',
] as const;

export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];

/** Statuses that occupy a stylist's time and must block competing bookings. */
export const ACTIVE_BOOKING_STATUSES: BookingStatusValue[] = [
  'PENDING',
  'CONFIRMED',
];

/** Statuses a customer may still cancel (no deadline policy in V1). */
export const CANCELLABLE_BOOKING_STATUSES: BookingStatusValue[] = [
  'PENDING',
  'CONFIRMED',
];

/** Allowed transitions from each status; terminal statuses have none. */
export const BOOKING_STATUS_TRANSITIONS: Record<
  BookingStatusValue,
  BookingStatusValue[]
> = {
  PENDING: ['CONFIRMED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
  REJECTED: [],
  NO_SHOW: [],
};
