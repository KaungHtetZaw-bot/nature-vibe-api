#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3cb44e6768b95498268de614bcc391e284b44eb4c7195a3197ec69db540f4dee/contract';
import startContract from '../../snapshots/3cb44e6768b95498268de614bcc391e284b44eb4c7195a3197ec69db540f4dee/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8a9f0d682384d0ce8f8cdd28918dbdf43d01a2b050986f6fbe9b92a4da876c90/contract';
import endContract from '../../snapshots/8a9f0d682384d0ce8f8cdd28918dbdf43d01a2b050986f6fbe9b92a4da876c90/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'CustomerProfile',
        column: col('avatar', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'StylistProfile',
        column: col('avatar', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
