import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and } from '@prisma/orm-postgres/orm-client';
import { db } from '../../prisma/db.js';
import {
  ACTIVE_BOOKING_STATUSES,
  type BookingStatusValue,
} from './booking-status.js';

/**
 * Availability reads only — no booking is created here. `BookingService`
 * performs its own conflict check inside the creating transaction; this
 * endpoint answers "what could I pick?" and is a best-effort view.
 */

/**
 * Salon local time (Asia/Yangon, UTC+6:30). `Time`/`TimeSlot`/`BusinessHour`
 * store wall-clock times, while bookings are stored as UTC instants, so every
 * comparison between the two goes through this offset.
 */
export const SALON_OFFSET_MINUTES = 390;

/** Booking start times are generated on this grid. */
export const SLOT_STEP_MINUTES = 15;

/** A booking conflicts when the two intervals share any instant. */
export function overlaps(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/** Wall-clock minutes-since-midnight for a `Time` column value (`HH:MM:SS`). */
function minutesOfDay(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export interface AvailabilityResult {
  date: string;
  stylistId: number;
  durationMinutes: number;
  availableSlots: string[];
}

@Injectable()
export class BookingAvailabilityService {
  /** Start times on `date` where a `durationMinutes` booking fits. */
  async availableSlots(params: {
    date: string;
    stylistId: number;
    durationMinutes: number;
  }): Promise<AvailabilityResult> {
    const { date, stylistId, durationMinutes } = params;

    const stylist = await db.orm.public.StylistProfile.whereUnique({ id: stylistId }).first();
    if (!stylist) {
      throw new NotFoundException('Stylist not found');
    }

    // The calendar day in salon-local time, as a UTC instant window.
    const localDayStart = new Date(`${date}T00:00:00.000Z`).getTime();
    const dayStart = new Date(localDayStart - SALON_OFFSET_MINUTES * 60_000);
    const dayEnd = new Date(localDayStart + 24 * 60 * 60 * 1000 - SALON_OFFSET_MINUTES * 60_000);
    const dayOfWeek = new Date(localDayStart).getUTCDay();

    const [businessHour, timeOffs, bookings] = await Promise.all([
      db.orm.public.BusinessHour.where((h) => h.dayOfWeek.eq(dayOfWeek)).first(),
      db.orm.public.StylistTimeOff
        .where((t) =>
          and(
            t.stylistId.eq(stylistId),
            t.startsAt.lt(dayEnd),
            t.endsAt.gt(dayStart),
          ),
        )
        .all(),
      db.orm.public.Booking
        .where((b) =>
          and(
            b.stylistId.eq(stylistId),
            b.startsAt.lt(dayEnd),
            b.endsAt.gt(dayStart),
          ),
        )
        .all(),
    ]);

    if (!businessHour || businessHour.isClosed) {
      return { date, stylistId, durationMinutes, availableSlots: [] };
    }

    const openMinutes = minutesOfDay(businessHour.openTime);
    const closeMinutes = minutesOfDay(businessHour.closeTime);

    const availableSlots: string[] = [];

    for (
      let start = openMinutes;
      start + durationMinutes <= closeMinutes;
      start += SLOT_STEP_MINUTES
    ) {
      // Build the candidate as a salon-local wall clock, then as a UTC instant.
      const localStart = localDayStart + start * 60_000;
      const startsAt = new Date(localStart - SALON_OFFSET_MINUTES * 60_000);
      const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);

      const blocked =
        timeOffs.some((t) => overlaps(startsAt, endsAt, t.startsAt, t.endsAt)) ||
        bookings.some(
          (b) =>
            ACTIVE_BOOKING_STATUSES.includes(b.status as BookingStatusValue) &&
            overlaps(startsAt, endsAt, b.startsAt, b.endsAt),
        );

      if (blocked) continue;

      const hh = String(Math.floor(start / 60)).padStart(2, '0');
      const mm = String(start % 60).padStart(2, '0');
      availableSlots.push(`${hh}:${mm}`);
    }

    return { date, stylistId, durationMinutes, availableSlots };
  }

  /** Sum of the requested rows' durations; throws when a row is unusable. */
  async resolveDuration(items: { serviceId: number; variantId?: number }[]): Promise<number> {
    if (items.length === 0) {
      throw new BadRequestException('At least one service is required');
    }

    let total = 0;

    for (const item of items) {
      const service = await db.orm.public.Service
        .whereUnique({ id: item.serviceId })
        .include('variants')
        .first();

      if (!service || !service.isActive) {
        throw new BadRequestException(`Service ${item.serviceId} is not bookable`);
      }

      if (item.variantId === undefined) {
        total += service.durationMinutes;
        continue;
      }

      const variant = service.variants.find((v) => v.id === item.variantId);
      if (!variant || !variant.isActive) {
        throw new BadRequestException(
          `Variant ${item.variantId} does not belong to service ${item.serviceId} or is inactive`,
        );
      }

      total += variant.durationMinutes;
    }

    return total;
  }
}
