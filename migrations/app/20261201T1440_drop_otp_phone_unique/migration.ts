#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/405cae9a6aa5f9b7aefcad1e21dd6a5af0297c12649f54a6bc6f8b9d98730794/contract';
import startContract from '../../snapshots/405cae9a6aa5f9b7aefcad1e21dd6a5af0297c12649f54a6bc6f8b9d98730794/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/da425aeacb04c9eff9750279d50bd0d208bbc1a0c328725c55c28ec33fb116e2/contract';
import endContract from '../../snapshots/da425aeacb04c9eff9750279d50bd0d208bbc1a0c328725c55c28ec33fb116e2/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'OtpChallenge',
        constraint: 'OtpChallenge_phone_key',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
