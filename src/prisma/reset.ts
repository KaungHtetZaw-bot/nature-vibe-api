import { db } from "./db.js"

try {
  const plan = db.raw.sql`TRUNCATE TABLE "public"."Role" CASCADE`.affectedCount().build()
  await db.execute(plan)
  console.log('All data deleted!');
} finally {
  await db.close();
}