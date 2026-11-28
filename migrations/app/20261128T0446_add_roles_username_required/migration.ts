#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1dda383acfe3f931f581d24a4f0e9eba17d3f34c1ca61bbb6d009b6be43f1092/contract';
import startContract from '../../snapshots/1dda383acfe3f931f581d24a4f0e9eba17d3f34c1ca61bbb6d009b6be43f1092/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/242847a66cdfc63de86a84fba1dcf2519e547affe7f1c81fcc070e2a50b251a9/contract';
import endContract from '../../snapshots/242847a66cdfc63de86a84fba1dcf2519e547affe7f1c81fcc070e2a50b251a9/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';

const { sql: db, contract } = postgres({ contract: contractFromJson<End>(endContract) });

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Role',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'UserRole',
        columns: [
          col('roleId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('userId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['userId', 'roleId'])],
      }),
      // Intermediate fill before SET NOT NULL: rows still holding NULL get
      // `username = email` (unique by construction, pure builder expressions —
      // no raw SQL). Overwrite with preferred values afterwards; rows filled
      // before this migration runs are skipped via `postcheck_pre_satisfied`.
      this.dataTransform(contract, 'handle-nulls-User-username', {
        backfillsColumn: { schema: 'public', table: 'User', column: 'username' },
        check: () => db.public.User.select('id').where((f, fns) => fns.eq(f.username, null)).limit(1),
        run: () =>
          db.public.User.update((row) => ({ username: row.email })).where((f, fns) =>
            fns.eq(f.username, null),
          ),
      }),
      this.setNotNull({ schema: 'public', table: 'User', column: 'username' }),
      this.addUnique({
        schema: 'public',
        table: 'Role',
        constraint: 'Role_name_key',
        columns: ['name'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserRole',
        index: 'UserRole_roleId_idx_ffccc9a4',
        columns: ['roleId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'UserRole',
        index: 'UserRole_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserRole',
        foreignKey: {
          name: 'UserRole_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'UserRole',
        foreignKey: {
          name: 'UserRole_roleId_fkey',
          columns: ['roleId'],
          references: { schema: 'public', table: 'Role', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
