#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b2e31e148e14a7ea8b5d84a0e7ad7cda0355da28b473dca66f44e9452e7ed61a/contract';
import endContract from '../../snapshots/b2e31e148e14a7ea8b5d84a0e7ad7cda0355da28b473dca66f44e9452e7ed61a/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/b3836b47d124d2adbcf72c2ac7f0a121fa6e3dfb6f2e83f498947ee3083d4897/contract';
import startContract from '../../snapshots/b3836b47d124d2adbcf72c2ac7f0a121fa6e3dfb6f2e83f498947ee3083d4897/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Notification',
        constraint: 'Notification_type_check_4328969e',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Notification',
        constraint: 'Notification_type_check_7393b0f4',
        expression: sql`"type" IN ('BOOKING_CREATED', 'BOOKING_CONFIRMED', 'BOOKING_CANCELLED', 'BOOKING_COMPLETED', 'BOOKING_REMINDER', 'GENERAL')`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
