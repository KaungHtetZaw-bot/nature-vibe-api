import { db } from "../db.js";
import { userSeeds } from "./user-seeds.js";

const seeds = async () => {
    await userSeeds(db)
}

seeds()