#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/405cae9a6aa5f9b7aefcad1e21dd6a5af0297c12649f54a6bc6f8b9d98730794/contract';
import endContract from '../../snapshots/405cae9a6aa5f9b7aefcad1e21dd6a5af0297c12649f54a6bc6f8b9d98730794/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a3db8adbe8574ec1cf32465f283a0c9c30408afe3cc28ad900a595fede7f8b5f/contract';
import startContract from '../../snapshots/a3db8adbe8574ec1cf32465f283a0c9c30408afe3cc28ad900a595fede7f8b5f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addRequiredColumnToEmptyTable({
        schema: 'public',
        table: 'OtpChallenge',
        column: 'purpose',
        type: 'text',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'OtpChallenge',
        constraint: 'OtpChallenge_purpose_check_eb290ef8',
        expression: sql`"purpose" IN ('PHONE_VERIFICATION', 'PASSWORD_RESET', 'PHONE_CHANGE')`,
      }),
      this.addUnique({
        schema: 'public',
        table: 'OtpChallenge',
        constraint: 'OtpChallenge_phone_purpose_key',
        columns: ['phone', 'purpose'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
