#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8a9f0d682384d0ce8f8cdd28918dbdf43d01a2b050986f6fbe9b92a4da876c90/contract';
import startContract from '../../snapshots/8a9f0d682384d0ce8f8cdd28918dbdf43d01a2b050986f6fbe9b92a4da876c90/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8fe68798d6346c0feaf1f423078ce0aec80b8deac1d093142ef9db01b9340aac/contract';
import endContract from '../../snapshots/8fe68798d6346c0feaf1f423078ce0aec80b8deac1d093142ef9db01b9340aac/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      ...this.renameColumn({
        schema: 'public',
        table: 'Booking',
        column: 'startAt',
        to: 'startsAt',
      }),
      ...this.renameColumn({ schema: 'public', table: 'Booking', column: 'endAt', to: 'endsAt' }),
      ...this.renameColumn({
        schema: 'public',
        table: 'Booking',
        column: 'totalDurationMinutes',
        to: 'totalDuration',
      }),
      ...this.renameColumn({
        schema: 'public',
        table: 'Booking',
        column: 'notes',
        to: 'customerNote',
      }),
      ...this.renameColumn({
        schema: 'public',
        table: 'Booking',
        column: 'staffId',
        to: 'stylistId',
      }),
      ...this.renameColumn({
        schema: 'public',
        table: 'BookingItem',
        column: 'position',
        to: 'order',
      }),
      ...this.renameColumn({
        schema: 'public',
        table: 'BookingItem',
        column: 'unitPrice',
        to: 'price',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'Booking',
        constraint: 'Booking_customerId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'Booking',
        constraint: 'Booking_stylistId_fkey',
        kind: 'foreignKey',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Booking',
        constraint: 'Booking_status_check_fd210126',
      }),
      this.dropColumn({ schema: 'public', table: 'BookingItem', column: 'endAt' }),
      this.dropColumn({ schema: 'public', table: 'BookingItem', column: 'startAt' }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Notification',
        constraint: 'Notification_type_check_7393b0f4',
      }),
      this.createTable({
        schema: 'public',
        table: 'BusinessHour',
        columns: [
          col('closeTime', 'time', { notNull: true, codecRef: { codecId: 'pg/time-string@1' } }),
          col('dayOfWeek', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isClosed', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('openTime', 'time', { notNull: true, codecRef: { codecId: 'pg/time-string@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'StylistTimeOff',
        columns: [
          col('endsAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('startsAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('stylistId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'TimeSlot',
        columns: [
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('isActive', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('startTime', 'time', { notNull: true, codecRef: { codecId: 'pg/time-string@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Booking',
        column: col('cancellationReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Booking',
        column: col('rejectionReason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumnWithTemporaryDefault({
        schema: 'public',
        table: 'BookingItem',
        column: 'updatedAt',
        type: 'timestamptz(3)',
        temporaryDefault: sql`'epoch'`,
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Booking',
        constraint: 'Booking_status_check_28888ec7',
        expression: sql`"status" IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED', 'NO_SHOW')`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'BusinessHour',
        constraint: 'BusinessHour_dayOfWeek_key',
        columns: ['dayOfWeek'],
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Notification',
        constraint: 'Notification_type_check_d0501951',
        expression: sql`"type" IN ('BOOKING_CREATED', 'BOOKING_CONFIRMED', 'BOOKING_REJECTED', 'BOOKING_CANCELLED', 'BOOKING_COMPLETED', 'BOOKING_REMINDER', 'GENERAL')`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'TimeSlot',
        constraint: 'TimeSlot_startTime_key',
        columns: ['startTime'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StylistTimeOff',
        index: 'StylistTimeOff_stylistId_idx_125c92b1',
        columns: ['stylistId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StylistTimeOff',
        index: 'StylistTimeOff_stylistId_startsAt_idx_4018fc9a',
        columns: ['stylistId', 'startsAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'TimeSlot',
        index: 'TimeSlot_isActive_idx_77fe3ba1',
        columns: ['isActive'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Booking',
        foreignKey: {
          name: 'Booking_customerId_fkey',
          columns: ['customerId'],
          references: { schema: 'public', table: 'CustomerProfile', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Booking',
        foreignKey: {
          name: 'Booking_stylistId_fkey',
          columns: ['stylistId'],
          references: { schema: 'public', table: 'StylistProfile', columns: ['id'] },
          onDelete: 'restrict',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StylistTimeOff',
        foreignKey: {
          name: 'StylistTimeOff_stylistId_fkey',
          columns: ['stylistId'],
          references: { schema: 'public', table: 'StylistProfile', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
