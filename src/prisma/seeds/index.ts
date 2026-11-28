import { db } from "../db.js";
import { roleSeeds } from "./role-seeds.js";
import { userSeeds } from "./user-seeds.js";

const seeds = async () => {
    // Roles after users: the role backfill needs every seeded user present.
    await roleSeeds(db)
    await userSeeds(db)
}

seeds().catch((error) => {
    console.error("seeding failed:", error);
    process.exitCode = 1;
})
