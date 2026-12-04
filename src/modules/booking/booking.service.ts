import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and } from '@prisma/orm-postgres/orm-client';
import { randomBytes } from 'node:crypto';
import { db } from '../../prisma/db.js';
import type { AuthenticatedUser } from '../../auth/strategies/jwt/jwt.strategy.js';
import {
  ACTIVE_BOOKING_STATUSES,
  BOOKING_STATUS_TRANSITIONS,
} from './booking-status.js';
import {
  CreateBookingDto,
  CreateBookingItemDto,
} from './dto/create-booking.dto.js';
import { QueryBookingDto } from './dto/query-booking.dto.js';
import { UpdateBookingDto } from './dto/update-booking.dto.js';

interface PreparedItem {
  serviceId: number;
  variantId: number | null;
  position: number;
  serviceName: string;
  variantName: string | null;
  unitPrice: number;
  durationMinutes: number;
  startAt: Date;
  endAt: Date;
}

@Injectable()
export class BookingService {
  async create(createBookingDto: CreateBookingDto, customerId: number) {
    const staff = await db.orm.public.User.whereUnique({
      id: createBookingDto.staffId,
    })
      .include('roles', (roles) => roles.select('name'))
      .first();

    if (!staff) {
      throw new NotFoundException('Staff member not found');
    }
    if (
      !staff.roles.some((role) => role.name === 'staff' || role.name === 'admin')
    ) {
      throw new BadRequestException(
        'staffId must reference a staff or admin user',
      );
    }

    const startAt = new Date(createBookingDto.startAt);
    if (startAt.getTime() <= Date.now()) {
      throw new BadRequestException('startAt must be in the future');
    }

    const prepared = await this.prepareItems(createBookingDto.items, startAt);

    const booking = await db.transaction(async (tx) => {
      // Serialize concurrent creates for this staff member: every create locks
      // this row before reading the slot, so competing creates queue here.
      // FOR NO KEY UPDATE still blocks them without taking part in the
      // foreign-key check the booking insert performs on the same row.
      await tx.orm.public.User.where({ id: createBookingDto.staffId })
        .forNoKeyUpdate()
        .first();

      const conflict = await tx.orm.public.Booking.where((b) =>
        and(
          b.staffId.eq(createBookingDto.staffId),
          b.startAt.lt(prepared.endAt),
          b.endAt.gt(startAt),
          b.status.in(ACTIVE_BOOKING_STATUSES),
        ),
      ).first();

      if (conflict) {
        throw new ConflictException(
          'The selected staff member is already booked for this time slot',
        );
      }

      return tx.orm.public.Booking.create({
        bookingCode: this.generateBookingCode(),
        customerId,
        staffId: createBookingDto.staffId,
        startAt,
        endAt: prepared.endAt,
        totalPrice: prepared.totalPrice,
        totalDurationMinutes: prepared.totalDurationMinutes,
        status: 'PENDING',
        notes: createBookingDto.notes ?? null,
        items: (items) => items.create(prepared.items),
      });
    });

    return this.loadBooking(booking.id);
  }

  async findAll(query: QueryBookingDto, user: AuthenticatedUser) {
    const { customerId: queryCustomerId, staffId, status, from, to } = query;

    // Customers only ever see their own bookings.
    const customerId = this.isStaffOrAdmin(user)
      ? queryCustomerId
      : user.userId;

    let bookings = db.orm.public.Booking;
    if (customerId !== undefined) {
      bookings = bookings.where((b) => b.customerId.eq(customerId));
    }
    if (staffId !== undefined) {
      bookings = bookings.where((b) => b.staffId.eq(staffId));
    }
    if (status !== undefined) {
      bookings = bookings.where((b) => b.status.eq(status));
    }
    if (from !== undefined) {
      bookings = bookings.where((b) => b.startAt.gte(new Date(from)));
    }
    if (to !== undefined) {
      bookings = bookings.where((b) => b.startAt.lte(new Date(to)));
    }

    return bookings
      .orderBy([(b) => b.startAt.desc(), (b) => b.id.desc()])
      .include('customer', (customer) => customer.select('id', 'name', 'phone'))
      .include('staff', (staff) => staff.select('id', 'name', 'phone'))
      .include('items', (items) => items.orderBy((item) => item.position.asc()))
      .all();
  }

  async findOne(id: number, user: AuthenticatedUser) {
    const booking = await this.loadBooking(id);
    this.assertCanAccess(booking, user);
    return booking;
  }

  async updateStatus(id: number, dto: UpdateBookingDto) {
    await db.transaction(async (tx) => {
      const booking = await tx.orm.public.Booking.where({ id })
        .forNoKeyUpdate()
        .first();
      if (!booking) {
        throw new NotFoundException('Booking not found');
      }

      const allowed = BOOKING_STATUS_TRANSITIONS[booking.status];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          `Cannot change status from ${booking.status} to ${dto.status}`,
        );
      }

      await tx.orm.public.Booking.where({ id }).update({ status: dto.status });
    });

    return this.loadBooking(id);
  }

  async cancel(id: number, user: AuthenticatedUser) {
    await db.transaction(async (tx) => {
      const booking = await tx.orm.public.Booking.where({ id })
        .forNoKeyUpdate()
        .first();
      if (!booking) {
        throw new NotFoundException('Booking not found');
      }
      this.assertCanAccess(booking, user);

      if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) {
        throw new BadRequestException(
          `Cannot cancel a ${booking.status} booking`,
        );
      }

      await tx.orm.public.Booking.where({ id }).update({
        status: 'CANCELLED',
      });
    });

    return this.loadBooking(id);
  }

  async remove(id: number) {
    const booking = await this.loadBooking(id);
    await db.orm.public.Booking.where({ id }).delete();
    return booking;
  }

  /** Resolves services/variants and lays the items out back-to-back from `startAt`. */
  private async prepareItems(itemDtos: CreateBookingItemDto[], startAt: Date) {
    const serviceIds = [...new Set(itemDtos.map((item) => item.serviceId))];
    const variantIds = [
      ...new Set(
        itemDtos
          .map((item) => item.variantId)
          .filter((id): id is number => id !== undefined),
      ),
    ];

    const services = await db.orm.public.Service.where((s) =>
      s.id.in(serviceIds),
    ).all();
    const serviceById = new Map(services.map((service) => [service.id, service]));

    const variants =
      variantIds.length > 0
        ? await db.orm.public.ServiceVariant.where((v) =>
            v.id.in(variantIds),
          ).all()
        : [];
    const variantById = new Map(variants.map((variant) => [variant.id, variant]));

    const items: PreparedItem[] = [];
    let cursor = startAt;
    let totalPrice = 0;
    let totalDurationMinutes = 0;

    for (const [index, dto] of itemDtos.entries()) {
      const service = serviceById.get(dto.serviceId);
      if (!service || !service.isActive) {
        throw new BadRequestException(
          `Service ${dto.serviceId} not found or inactive`,
        );
      }

      let variant: (typeof variants)[number] | undefined;
      if (dto.variantId !== undefined) {
        variant = variantById.get(dto.variantId);
        if (!variant || !variant.isActive) {
          throw new BadRequestException(
            `Variant ${dto.variantId} not found or inactive`,
          );
        }
        if (variant.serviceId !== service.id) {
          throw new BadRequestException(
            `Variant ${dto.variantId} does not belong to service ${service.id}`,
          );
        }
      }

      const durationMinutes = variant?.durationMinutes ?? service.durationMinutes;
      const unitPrice = service.basePrice + (variant?.additionalPrice ?? 0);
      const itemStart = cursor;
      const itemEnd = new Date(itemStart.getTime() + durationMinutes * 60_000);

      items.push({
        serviceId: service.id,
        variantId: variant?.id ?? null,
        position: index,
        serviceName: service.name,
        variantName: variant?.name ?? null,
        unitPrice,
        durationMinutes,
        startAt: itemStart,
        endAt: itemEnd,
      });

      totalPrice += unitPrice;
      totalDurationMinutes += durationMinutes;
      cursor = itemEnd;
    }

    return { items, totalPrice, totalDurationMinutes, endAt: cursor };
  }

  private async loadBooking(id: number) {
    const booking = await db.orm.public.Booking.where({ id })
      .include('customer', (customer) => customer.select('id', 'name', 'phone'))
      .include('staff', (staff) => staff.select('id', 'name', 'phone'))
      .include('items', (items) => items.orderBy((item) => item.position.asc()))
      .first();

    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    return booking;
  }

  private isStaffOrAdmin(user: AuthenticatedUser): boolean {
    return user.roles.includes('staff') || user.roles.includes('admin');
  }

  private assertCanAccess(
    booking: { customerId: number },
    user: AuthenticatedUser,
  ) {
    if (!this.isStaffOrAdmin(user) && booking.customerId !== user.userId) {
      throw new ForbiddenException('You do not have access to this booking');
    }
  }

  private generateBookingCode(): string {
    return `BK-${randomBytes(6).toString('hex').toUpperCase()}`;
  }
}
