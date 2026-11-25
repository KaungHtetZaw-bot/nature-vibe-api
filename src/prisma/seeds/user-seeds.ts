import { DBClient } from "./index.js"

const users = [ 
    {name: "Admin",username:"admin", email: "admin@example.com", password:"admin123"},
    {name:"Alice",username: "hair-stylish", email: "hair@example.com", password:"hair123"},
    {name:"Bob",username: "nail-stylish", email: "nail@example.com", password:"nail123"},
    {name:"Eddy",username: "customer1", email: "customer1@example.com", password:"admin123"},
    {name:"Dumy",username: "customer2", email: "customer2@example.com", password:"password"},
    {name:"Garp",username: "customer3", email: "customer3@example.com", password:"password"},
    {name:"Mya Mya",username: "customer4", email: "customer4@example.com", password:"password"},
 ]

export const userSeeds = async (db:DBClient) => {
    console.log("user seeding start.......")
    await db.orm.public.User.createAll(users,{onConflict:"skip"})
    console.log("user seeding end!!!")
}