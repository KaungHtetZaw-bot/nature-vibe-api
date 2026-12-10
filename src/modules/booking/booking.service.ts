import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and } from '@prisma/orm-postgres/orm-client';
import { db } from '../../prisma/db.js';
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import {
  type CreateNotificationInput,
  type NotificationData,
  NotificationService,
} from '../notifications/notification.service.js';
import {
  ACTIVE_BOOKING_STATUSES,
  BOOKING_STATUS_TRANSITIONS,
  CANCELLABLE_BOOKING_STATUSES,
  type BookingStatusValue,
} from './booking-status.js';
import {
  BookingAvailabilityService,
  overlaps,
  SALON_OFFSET_MINUTES,
} from './booking-availability.service.js';
import type { CreateBookingDto } from './dto/create-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';

/** A booking row with its relations loaded — the shape every read builds on. */
interface BookingRow {
  id: number;
  bookingCode: string;
  customerId: number;
  stylistId: number;
  startsAt: Date;
  endsAt: Date;
  totalPrice: number;
  totalDuration: number;
  status: BookingStatusValue;
  customerNote: string | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  customer: {
    id: number;
    userId: number;
    avatar: string | null;
    user?: { id: number; name: string } | null;
  } | null;
  stylist: {
    id: number;
    userId: number;
    avatar: string | null;
    user?: { id: number; name: string } | null;
  } | null;
  items: {
    id: number;
    serviceId: number;
    variantId: number | null;
    order: number;
    serviceName: string;
    variantName: string | null;
    price: number;
    durationMinutes: number;
  }[];
}

export interface BookingItemView {
  id: number;
  serviceId: number;
  variantId: number | null;
  order: number;
  serviceName: string;
  variantName: string | null;
  price: number;
  durationMinutes: number;
}

export interface BookingView {  id: number;
  bookingCode: string;
  startsAt: string;
  endsAt: string;
  totalPrice: number;
  totalDuration: number;
  status: BookingStatusValue;
  customerNote: string | null;
  rejectionReason: string | null;
  cancellationReason: string | null;
  customer: { id: number; name: string; avatar: string | null } | null;
  stylist: { id: number; name: string; avatar: string | null } | null;
  items: BookingItemView[];
}

@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly availability: BookingAvailabilityService,
    private readonly notifications: NotificationService,
  ) {}

  // ---------------------------------------------------------------- reads

  /** `GET /bookings/me` — a customer's own bookings, newest first. */
  async findMine(userId: number, query: QueryBookingDto): Promise<{ data: BookingView[]; meta: object }> {
    const profile = await db.orm.public.CustomerProfile
      .where((p) => p.userId.eq(userId))
      .first();
    if (!profile) {
      throw new ForbiddenException('A customer profile is required');
    }

    return this.query(Object.assign(new QueryBookingDto(), query, { customerId: profile.id }));
  }

  /** `GET /bookings` — Admin/Staff filtered list. */
  async query(query: QueryBookingDto): Promise<{ data: BookingView[]; meta: object }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [rows, total] = await Promise.all([
      this.listRows(query, page, limit),
      this.countRows(query),
    ]);

    return {
      data: rows.map((row) => this.serialize(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /** `GET /bookings/:id` — owner or Admin/Staff. */
  async findOne(userId: number, roles: string[], id: number): Promise<BookingView> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException('Booking not found');
    this.assertCanView(row, userId, roles);
    return this.serialize(row);
  }

  // ------------------------------------------------------------ creation

  /** `POST /bookings` — customer only; price/duration/end come from the DB. */
  async create(user: AuthenticatedUser, dto: CreateBookingDto): Promise<BookingView> {
    const profile = await db.orm.public.CustomerProfile
      .where((p) => p.userId.eq(user.userId))
      .first();

    if (!profile) {
      throw new ForbiddenException('A customer profile is required to book');
    }

    const startsAt = new Date(dto.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      throw new BadRequestException('startsAt must be a valid ISO date');
    }

    const prepared = await this.prepareItems(dto.items);
    const totalDuration = prepared.reduce((sum, item) => sum + item.durationMinutes, 0);
    const totalPrice = prepared.reduce((sum, item) => sum + item.price, 0);
    const endsAt = new Date(startsAt.getTime() + totalDuration * 60_000);

    // One transaction: serialize on the stylist row, then re-check everything
    // that could have changed since the availability endpoint answered.
    const created = await db.transaction(
      async (tx) => {
        // Lock first — the ORM refuses a locking clause combined with
        // `.include()`, so display fields are read after the row is held.
        const stylist = await tx.orm.public.StylistProfile
          .whereUnique({ id: dto.stylistId })
          .forNoKeyUpdate()
          .first();

        if (!stylist) {
          throw new NotFoundException('Stylist not found');
        }
        if (!stylist.isAvailable) {
          throw new ConflictException('This stylist is not accepting bookings');
        }

        await this.assertWithinBusinessHours(startsAt, endsAt);
        await this.assertNoTimeOff(tx, dto.stylistId, startsAt, endsAt);
        await this.assertNoOverlap(tx, dto.stylistId, startsAt, endsAt);

        const bookingCode = randomBookingCode();
        const booking = await tx.orm.public.Booking.create({
          bookingCode,
          customerId: profile.id,
          stylistId: dto.stylistId,
          startsAt,
          endsAt,
          totalPrice,
          totalDuration,
          status: 'PENDING',
          customerNote: dto.customerNote ?? null,
        });

        await Promise.all(
          prepared.map((item, index) =>
            tx.orm.public.BookingItem.create({
              bookingId: booking.id,
              serviceId: item.serviceId,
              variantId: item.variantId,
              order: index + 1,
              serviceName: item.serviceName,
              variantName: item.variantName,
              price: item.price,
              durationMinutes: item.durationMinutes,
            }),
          ),
        );

        return { id: booking.id, bookingCode: booking.bookingCode };
      },
      { isolationLevel: 'ReadCommitted', timeout: 15_000 },
    );

    const row = await this.findRow(created.id);
    if (!row) throw new NotFoundException('Booking not found');

    // Best-effort: a failed push must never undo a valid booking.
    await this.safeNotify({
      userId: profile.userId,
      type: 'BOOKING_CREATED',
      title: 'Booking requested',
      body: `Your booking ${created.bookingCode} is awaiting confirmation.`,
      data: { bookingId: created.id, bookingCode: created.bookingCode, screen: 'BookingDetails' },
    });

    return this.serialize(row);
  }

  // ----------------------------------------------------------- lifecycle

  /** `PATCH /bookings/:id/confirm` — Admin/Staff, PENDING only. */
  async confirm(id: number): Promise<BookingView> {
    const row = await this.transition(id, 'PENDING', 'CONFIRMED');

    // The schedule may have moved since the booking was made.
    const stylist = await db.orm.public.StylistProfile
      .whereUnique({ id: row.stylistId })
      .first();
    if (!stylist?.isAvailable) {
      throw new ConflictException('This stylist is no longer available');
    }
    await this.assertWithinBusinessHours(row.startsAt, row.endsAt);
    await this.assertNoTimeOff(db, row.stylistId, row.startsAt, row.endsAt);

    await this.safeNotify({
      userId: row.customer?.userId ?? null,
      type: 'BOOKING_CONFIRMED',
      title: 'Booking confirmed',
      body: `Your booking ${row.bookingCode} is confirmed.`,
      data: { bookingId: row.id, bookingCode: row.bookingCode, screen: 'BookingDetails' },
    });

    return this.reload(row.id);
  }

  /** `PATCH /bookings/:id/reject` — Admin/Staff, PENDING only. */
  async reject(id: number, reason: string): Promise<BookingView> {
    const row = await this.transition(id, 'PENDING', 'REJECTED', { rejectionReason: reason });

    await this.safeNotify({
      userId: row.customer?.userId ?? null,
      type: 'BOOKING_REJECTED',
      title: 'Booking rejected',
      body: `Your booking ${row.bookingCode} was rejected: ${reason}`,
      data: { bookingId: row.id, bookingCode: row.bookingCode, screen: 'BookingDetails' },
    });

    return this.reload(row.id);
  }

  /** `PATCH /bookings/:id/cancel` — owner or Admin/Staff; PENDING/CONFIRMED. */
  async cancel(
    userId: number,
    roles: string[],
    id: number,
    cancellationReason?: string,
  ): Promise<BookingView> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException('Booking not found');
    this.assertCanView(row, userId, roles);

    const isStaff = this.isStaff(roles);
    const ownsBooking = row.customer?.userId === userId;
    if (!isStaff && !ownsBooking) {
      throw new ForbiddenException('You can only cancel your own booking');
    }

    const updated = await this.transition(
      id,
      CANCELLABLE_BOOKING_STATUSES,
      'CANCELLED',
      cancellationReason ? { cancellationReason } : {},
    );

    await this.safeNotify({
      userId: row.customer?.userId ?? null,
      type: 'BOOKING_CANCELLED',
      title: 'Booking cancelled',
      body: `Your booking ${row.bookingCode} was cancelled.`,
      data: { bookingId: row.id, bookingCode: row.bookingCode, screen: 'BookingDetails' },
    });

    return this.reload(updated.id);
  }

  /** `PATCH /bookings/:id/complete` — Admin/Staff, CONFIRMED only. */
  async complete(id: number): Promise<BookingView> {
    await this.transition(id, 'CONFIRMED', 'COMPLETED');
    return this.reload(id);
  }

  // ------------------------------------------------------------ internals

  private isStaff(roles: string[]): boolean {
    return roles.includes('admin') || roles.includes('staff');
  }

  private assertCanView(row: BookingRow, userId: number, roles: string[]): void {
    if (this.isStaff(roles)) return;
    if (row.customer?.userId === userId) return;
    throw new ForbiddenException('This booking does not belong to you');
  }

  private async findRow(id: number): Promise<BookingRow | null> {
    return db.orm.public.Booking
      .whereUnique({ id })
      .include('items', (items) => items.orderBy((i) => i.order.asc()))
      .include('customer', (customer) =>
        customer.include('user', (user) => user.select('id', 'name')))
      .include('stylist', (stylist) =>
        stylist.include('user', (user) => user.select('id', 'name')))
      .first() as unknown as Promise<BookingRow | null>;
  }

  private async reload(id: number): Promise<BookingView> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException('Booking not found');
    return this.serialize(row);
  }

  /**
   * Move a booking from `from` to `to` under a row lock so concurrent
   * confirm/reject/cancel/complete calls cannot both win.
   */
  private async transition(
    id: number,
    from: BookingStatusValue | BookingStatusValue[],
    to: BookingStatusValue,
    extra: Record<string, string> = {},
  ): Promise<BookingRow> {
    const allowedFrom = Array.isArray(from) ? from : [from];

    const result = await db.transaction(async (tx) => {
      // Lock the row alone first (the ORM refuses `.include()` with a lock),
      // then read it with relations for the notification payload.
      const locked = await tx.orm.public.Booking
        .whereUnique({ id })
        .forUpdate()
        .first();

      if (!locked) {
        throw new NotFoundException('Booking not found');
      }
      if (!allowedFrom.includes(locked.status)) {
        const verb =
          to === 'CANCELLED'
            ? 'cancelled'
            : to === 'CONFIRMED'
              ? 'confirmed'
              : to === 'REJECTED'
                ? 'rejected'
                : 'completed';
        throw new ConflictException(
          `Only ${allowedFrom.join('/')} bookings can be ${verb}`,
        );
      }
      if (!BOOKING_STATUS_TRANSITIONS[locked.status].includes(to)) {
        throw new ConflictException(`A ${locked.status} booking cannot become ${to}`);
      }

      await tx.orm.public.Booking.whereUnique({ id }).update({
        status: to,
        ...extra,
      } as never);

      return tx.orm.public.Booking
        .whereUnique({ id })
        .include('customer', (customer) =>
          customer.include('user', (user) => user.select('id', 'name')))
        .include('stylist', (stylist) =>
          stylist.include('user', (user) => user.select('id', 'name')))
        .first() as unknown as BookingRow;
    }, { isolationLevel: 'ReadCommitted', timeout: 10_000 });

    return result;
  }

  private async prepareItems(
    items: { serviceId: number; variantId?: number }[],
  ): Promise<
    {
      serviceId: number;
      variantId: number | null;
      serviceName: string;
      variantName: string | null;
      price: number;
      durationMinutes: number;
    }[]
  > {
    const seen = new Set<number>();
    const prepared = [];

    for (const item of items) {
      if (seen.has(item.serviceId)) {
        throw new BadRequestException(`Service ${item.serviceId} is listed more than once`);
      }
      seen.add(item.serviceId);

      const service = await db.orm.public.Service
        .whereUnique({ id: item.serviceId })
        .include('variants')
        .first();

      if (!service || !service.isActive) {
        throw new BadRequestException(`Service ${item.serviceId} is not bookable`);
      }

      if (item.variantId === undefined) {
        prepared.push({
          serviceId: service.id,
          variantId: null,
          serviceName: service.name,
          variantName: null,
          price: service.basePrice,
          durationMinutes: service.durationMinutes,
        });
        continue;
      }

      const variant = service.variants.find((v) => v.id === item.variantId);
      if (!variant || !variant.isActive) {
        throw new BadRequestException(
          `Variant ${item.variantId} does not belong to service ${item.serviceId} or is inactive`,
        );
      }

      prepared.push({
        serviceId: service.id,
        variantId: variant.id,
        serviceName: service.name,
        variantName: variant.name,
        price: service.basePrice + variant.additionalPrice,
        durationMinutes: variant.durationMinutes,
      });
    }

    return prepared;
  }

  private async assertWithinBusinessHours(startsAt: Date, endsAt: Date): Promise<void> {
    // Salon wall clock (UTC+6:30) — matches `BusinessHour.openTime/closeTime`.
    const localStart = new Date(startsAt.getTime() + SALON_OFFSET_MINUTES * 60_000);
    const localEnd = new Date(endsAt.getTime() + SALON_OFFSET_MINUTES * 60_000);
    const dayOfWeek = localStart.getUTCDay();

    const businessHour = await db.orm.public.BusinessHour
      .where((h) => h.dayOfWeek.eq(dayOfWeek))
      .first();

    if (!businessHour || businessHour.isClosed) {
      throw new BadRequestException('The salon is closed on that day');
    }

    const open = timeToMinutes(businessHour.openTime);
    const close = timeToMinutes(businessHour.closeTime);
    const startMinutes = localStart.getUTCHours() * 60 + localStart.getUTCMinutes();
    const endMinutes = localEnd.getUTCHours() * 60 + localEnd.getUTCMinutes();

    if (startMinutes < open || endMinutes > close) {
      throw new BadRequestException(
        `Bookings must run between ${businessHour.openTime.slice(0, 5)} and ${businessHour.closeTime.slice(0, 5)}`,
      );
    }
  }

  private async assertNoTimeOff(
    executor: { orm: typeof db.orm },
    stylistId: number,
    startsAt: Date,
    endsAt: Date,
  ): Promise<void> {
    const timeOffs = await executor.orm.public.StylistTimeOff
      .where((t) =>
        and(
          t.stylistId.eq(stylistId),
          t.startsAt.lt(endsAt),
          t.endsAt.gt(startsAt),
        ),
      )
      .all();

    if (timeOffs.length > 0) {
      throw new ConflictException('The stylist is off during that time');
    }
  }

  private async assertNoOverlap(
    executor: { orm: typeof db.orm },
    stylistId: number,
    startsAt: Date,
    endsAt: Date,
  ): Promise<void> {
    const active = await executor.orm.public.Booking
      .where((b) =>
        and(
          b.stylistId.eq(stylistId),
          b.startsAt.lt(endsAt),
          b.endsAt.gt(startsAt),
        ),
      )
      .all();

    const conflicting = active.find((b) =>
      ACTIVE_BOOKING_STATUSES.includes(b.status) && overlaps(startsAt, endsAt, b.startsAt, b.endsAt),
    );

    if (conflicting) {
      throw new ConflictException('That time is already booked');
    }
  }

  /** Swallow notification failures — the booking state must stand. */
  private async safeNotify(input: Omit<CreateNotificationInput, 'userId'> & { userId: number | null }): Promise<void> {
    if (input.userId === null) return;

    try {
      await this.notifications.create({
        ...input,
        userId: input.userId,
        data: input.data as NotificationData | undefined,
      });
    } catch (error) {
      this.logger.warn(
        `notification ${input.type} for booking failed: ${(error as Error).message}`,
      );
    }
  }

  private serialize(row: BookingRow): BookingView {
    return {
      id: row.id,
      bookingCode: row.bookingCode,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      totalPrice: row.totalPrice,
      totalDuration: row.totalDuration,
      status: row.status,
      customerNote: row.customerNote,
      rejectionReason: row.rejectionReason,
      cancellationReason: row.cancellationReason,
      customer: row.customer
        ? {
            id: row.customer.id,
            name: row.customer.user?.name ?? '',
            avatar: row.customer.avatar,
          }
        : null,
      stylist: row.stylist
        ? {
            id: row.stylist.id,
            name: row.stylist.user?.name ?? '',
            avatar: row.stylist.avatar,
          }
        : null,
      items: row.items.map((item) => ({
        id: item.id,
        serviceId: item.serviceId,
        variantId: item.variantId,
        order: item.order,
        serviceName: item.serviceName,
        variantName: item.variantName,
        price: item.price,
        durationMinutes: item.durationMinutes,
      })),
    };
  }

  // query helpers kept separate so `query()` stays readable
  private async listRows(query: QueryBookingDto, page: number, limit: number): Promise<BookingRow[]> {
    const filter = this.buildFilter(query);
    const base = filter
      ? db.orm.public.Booking.where(filter as never)
      : db.orm.public.Booking;

    return base
      .orderBy((b) => b.startsAt.desc())
      .limit(limit)
      .offset((page - 1) * limit)
      .include('items', (items) => items.orderBy((i) => i.order.asc()))
      .include('customer', (customer) => customer.include('user', (user) => user.select('id', 'name')))
      .include('stylist', (stylist) => stylist.include('user', (user) => user.select('id', 'name')))
      .all() as unknown as Promise<BookingRow[]>;
  }

  private async countRows(query: QueryBookingDto): Promise<number> {
    const filter = this.buildFilter(query);
    const result = filter
      ? await db.orm.public.Booking.where(filter as never).aggregate((a) => ({ total: a.count() }))
      : await db.orm.public.Booking.aggregate((a) => ({ total: a.count() }));

    return result.total;
  }

  private buildFilter(query: QueryBookingDto): Record<string, unknown> {
    const filter: Record<string, unknown> = {};

    if (query.status) filter.status = query.status;
    if (query.stylistId) filter.stylistId = query.stylistId;
    if (query.customerId) filter.customerId = query.customerId;
    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) range.gte = new Date(query.from);
      if (query.to) range.lte = new Date(query.to);
      filter.startsAt = range;
    }

    return filter;
  }
}

function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function randomBookingCode(): string {
  return `VL-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}
