import { db } from "../db.js";
import { userSeeds } from "./user-seeds.js";

export type DBClient = typeof db
const seeds = async () => {
    await userSeeds(db)
}

seeds()