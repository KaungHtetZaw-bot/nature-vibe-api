import * as argon2 from 'argon2';
import type { DBClient } from '../db.js';

const users = [
  {
    name: 'Admin',
    username: 'admin',
    email: 'admin@example.com',
    phone: '+959100000001',
    password: 'admin123',
    role: 'admin',
  },
  {
    name: 'Alice',
    username: 'hair-stylish',
    email: 'hair@example.com',
    phone: '+959100000002',
    password: 'hair123',
    role: 'staff',
  },
  {
    name: 'Bob',
    username: 'nail-stylish',
    email: 'nail@example.com',
    phone: '+959100000003',
    password: 'nail123',
    role: 'staff',
  },
  {
    name: 'Eddy',
    username: 'customer1',
    email: 'customer1@example.com',
    phone: '+959100000004',
    password: 'admin123',
    role: 'customer',
  },
  {
    name: 'Dumy',
    username: 'customer2',
    email: 'customer2@example.com',
    phone: '+959100000005',
    password: 'password',
    role: 'customer',
  },
  {
    name: 'Garp',
    username: 'customer3',
    email: 'customer3@example.com',
    phone: '+959100000006',
    password: 'password',
    role: 'customer',
  },
  {
    name: 'Mya Mya',
    username: 'customer4',
    email: 'customer4@example.com',
    phone: '+959100000007',
    password: 'password',
    role: 'customer',
  },
];

export const userSeeds = async (db: DBClient) => {
  console.log('User seeding start.......');

  for (const user of users) {
    const hashedPassword = await argon2.hash(user.password);

    // Find existing role
    const role = await db.orm.public.Role.where({name:user.role}).first()

    if (!role) {
      throw new Error(`Role "${user.role}" not found`);
    }
    const now = new Date()
    // Create or update user
    const createdUser = await db.orm.public.User.upsert({
      create: {
        name: user.name,
        phone: user.phone,
        username: user.username,
        email: user.email,
        emailVerifiedAt: now,
        phoneVerifiedAt: now,
        password: hashedPassword,
      },
      update: {
        name: user.name,
        username: user.username,
      },
      conflictOn: { email: user.email },
    });

    // Create UserRole relationship
    await db.orm.public.UserRole.upsert({
      create: {
        userId: createdUser.id,
        roleId: role.id,
      },
      update: {},
      conflictOn: {
        userId: createdUser.id,
        roleId: role.id,
      },
    });
  }

  console.log('User seeding end!!!');
};