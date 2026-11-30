import 'dotenv/config';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);
export type DBClient = typeof db
export const db = postgres({
  contract,
  url: process.env['DATABASE_URL']!,
});
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
