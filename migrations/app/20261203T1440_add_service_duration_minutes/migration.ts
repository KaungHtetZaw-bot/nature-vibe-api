#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c7b389903233b3542d18e3ab1bc92870dd97e526a33b942a49c38a4e8af409a1/contract';
import startContract from '../../snapshots/c7b389903233b3542d18e3ab1bc92870dd97e526a33b942a49c38a4e8af409a1/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f812e702a1427a8724bb6e9965d073c2b48bd9c5cca3bf15926c9bef54edb1eb/contract';
import endContract from '../../snapshots/f812e702a1427a8724bb6e9965d073c2b48bd9c5cca3bf15926c9bef54edb1eb/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'Service',
        column: col('durationMinutes', 'int4', {
          notNull: true,
          default: lit(30),
          codecRef: { codecId: 'pg/int4@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
