import { DBClient } from '../db.js'

const roles = [
    { name: "customer" },
    { name: "staff" },
    { name: "admin" },
]
export const roleSeeds = async (db: DBClient) => {
    console.log("role seeding start.......")
    await db.orm.public.Role.createAll(roles, { onConflict: "skip" })
    console.log("role seeding end!!!")
}
