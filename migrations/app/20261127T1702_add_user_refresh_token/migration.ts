#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/1dda383acfe3f931f581d24a4f0e9eba17d3f34c1ca61bbb6d009b6be43f1092/contract';
import endContract from '../../snapshots/1dda383acfe3f931f581d24a4f0e9eba17d3f34c1ca61bbb6d009b6be43f1092/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/fa3322d343818b437b5200a3f2a6654c48d62a1148aa8e55303e9823d9db1b68/contract';
import startContract from '../../snapshots/fa3322d343818b437b5200a3f2a6654c48d62a1148aa8e55303e9823d9db1b68/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'User',
        column: col('refreshToken', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
