import { db } from "../db.js";
import { categorySeeds } from "./category-seeds.js";
import { roleSeeds } from "./role-seeds.js";
import { scheduleSeeds } from "./schedule-seeds.js";
import { serviceSeeds, serviceVariantSeeds } from "./service-seeds.js";
import { userSeeds } from "./user-seeds.js";

const seeds = async () => {
    // Roles after users: the role backfill needs every seeded user present.
    await roleSeeds(db)
    await userSeeds(db)
    await categorySeeds(db)
    await serviceSeeds(db)
    await serviceVariantSeeds(db)
    await scheduleSeeds(db)
}

seeds().catch((error) => {
    console.error("seeding failed:", error);
    process.exitCode = 1;
})
