import { DBClient } from '../db.js'

const roles = [
    { name: "Hair",imageUrl: "/uploads/images/categories/hair.jpeg" },
    { name: "Nail",imageUrl: "/uploads/images/categories/nail.jpeg" },
]
export const categorySeeds = async (db: DBClient) => {
    console.log("category seeding start.......")
    await db.orm.public.Category.createAll(roles, { onConflict: "skip" })
    console.log("category seeding end!!!")
}
