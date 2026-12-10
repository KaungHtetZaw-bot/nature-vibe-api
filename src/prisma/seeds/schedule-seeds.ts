import { DBClient } from "../db.js";

/**
 * Salon schedule defaults: Mon–Sat 09:00–18:00, Sunday closed, and a
 * 15-minute booking grid. Idempotent — re-seeding resets these rows to the
 * documented defaults without duplicating them.
 */
const businessHours = [
  { dayOfWeek: 0, openTime: "09:00", closeTime: "18:00", isClosed: true },
  { dayOfWeek: 1, openTime: "09:00", closeTime: "18:00", isClosed: false },
  { dayOfWeek: 2, openTime: "09:00", closeTime: "18:00", isClosed: false },
  { dayOfWeek: 3, openTime: "09:00", closeTime: "18:00", isClosed: false },
  { dayOfWeek: 4, openTime: "09:00", closeTime: "18:00", isClosed: false },
  { dayOfWeek: 5, openTime: "09:00", closeTime: "18:00", isClosed: false },
  { dayOfWeek: 6, openTime: "09:00", closeTime: "18:00", isClosed: false },
] as const;

/** 09:00 through 17:45, every 15 minutes. */
function buildTimeSlots(): string[] {
  const slots: string[] = [];
  for (let minutes = 9 * 60; minutes < 18 * 60; minutes += 15) {
    const h = String(Math.floor(minutes / 60)).padStart(2, "0");
    const m = String(minutes % 60).padStart(2, "0");
    slots.push(`${h}:${m}`);
  }
  return slots;
}

export const scheduleSeeds = async (db: DBClient) => {
  for (const hour of businessHours) {
    await db.orm.public.BusinessHour.upsert({
      create: {
        dayOfWeek: hour.dayOfWeek,
        openTime: hour.openTime as never,
        closeTime: hour.closeTime as never,
        isClosed: hour.isClosed,
      },
      update: {
        openTime: hour.openTime as never,
        closeTime: hour.closeTime as never,
        isClosed: hour.isClosed,
      },
      conflictOn: { dayOfWeek: hour.dayOfWeek },
    });
  }

  for (const startTime of buildTimeSlots()) {
    await db.orm.public.TimeSlot.upsert({
      create: { startTime: startTime as never, isActive: true },
      update: { isActive: true },
      conflictOn: { startTime: startTime as never },
    });
  }
};
