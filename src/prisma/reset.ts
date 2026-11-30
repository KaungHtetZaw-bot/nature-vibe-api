import { db } from "./db.js";

try {
  const truncatePlan = db.raw
    .sql`TRUNCATE TABLE "public"."Role", "public"."User", "public"."Category","public"."OtpChallenge" CASCADE`
    .affectedCount()
    .build();

  await db.execute(truncatePlan);
  console.log("All data deleted!");
} catch (err) {
  console.error("Failed to truncate tables:", err);
  throw err;
} finally {
  await db.close();
}