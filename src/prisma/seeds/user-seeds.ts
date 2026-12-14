import * as argon2 from 'argon2';
import type { DBClient } from '../db.js';

/**
 * Every profile row hangs off `userId`, so each user carries the profile
 * payloads for its role. Staff users get both a StaffProfile (internal
 * position/department) and a StylistProfile (the public, bookable one).
 */
const users = [
  {
    name: 'Admin',
    username: 'admin',
    email: 'admin@example.com',
    phone: '+959790000001',
    password: 'admin123',
    role: 'admin',
    adminProfile: {
      position: 'Store Manager',
      department: 'Management',
      hireDate: new Date('2024-01-15'),
    },
  },
  {
    name: 'Alice',
    username: 'hair-stylish',
    email: 'hair@example.com',
    phone: '+959790000002',
    password: 'hair123',
    role: 'staff',
    staffProfile: {
      position: 'Senior Hair Stylist',
      department: 'Hair',
      hireDate: new Date('2024-02-01'),
    },
    stylistProfile: {
      bio: 'Cut, colour and blow-outs — ten years behind the chair.',
      avatar: 'avatars/alice-avatar.jpg',
      experienceYears: 10,
      specialization: ['Hair', 'Color', 'Styling'],
      isAvailable: true,
    },
  },
  {
    name: 'Bob',
    username: 'nail-stylish',
    email: 'nail@example.com',
    phone: '+959970000003',
    password: 'nail123',
    role: 'staff',
    staffProfile: {
      position: 'Nail Technician',
      department: 'Nails',
      hireDate: new Date('2024-03-10'),
    },
    stylistProfile: {
      bio: 'Gel, acrylic and hand-painted nail art.',
      avatar: 'avatars/bob-avatar.jpg',
      experienceYears: 6,
      specialization: ['Nails', 'Nail Art'],
      isAvailable: true,
    },
  },
  {
    name: 'Eddy',
    username: 'customer1',
    email: 'customer1@example.com',
    phone: '+959420000004',
    password: 'admin123',
    role: 'customer',
    customerProfile: {
      dateOfBirth: new Date('1995-04-12'),
      gender: 'MALE' as const,
      address: '12 Yangon Road, Yangon',
    },
  },
  {
    name: 'Dumy',
    username: 'customer2',
    email: 'customer2@example.com',
    phone: '+959690000005',
    password: 'password',
    role: 'customer',
    customerProfile: {
      dateOfBirth: new Date('1998-09-30'),
      gender: 'FEMALE' as const,
      address: '34 Bago Street, Mandalay',
    },
  },
  {
    name: 'Garp',
    username: 'customer3',
    email: 'customer3@example.com',
    phone: '+959250000006',
    password: 'password',
    role: 'customer',
    customerProfile: {
      dateOfBirth: new Date('1990-12-01'),
      gender: 'PREFER_NOT_TO_SAY' as const,
    },
  },
  {
    name: 'Mya Mya',
    username: 'customer4',
    email: 'customer4@example.com',
    phone: '+959780000007',
    password: 'password',
    role: 'customer',
    customerProfile: {
      gender: 'FEMALE' as const,
      address: '56 35th Street, Naypyidaw',
    },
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

    // One row per profile model, keyed by the unique userId.
    if (user.adminProfile) {
      await db.orm.public.AdminProfile.upsert({
        create: { userId: createdUser.id, ...user.adminProfile },
        update: user.adminProfile,
        conflictOn: { userId: createdUser.id },
      });
    }

    if (user.staffProfile) {
      await db.orm.public.StaffProfile.upsert({
        create: { userId: createdUser.id, ...user.staffProfile },
        update: user.staffProfile,
        conflictOn: { userId: createdUser.id },
      });
    }

    if (user.stylistProfile) {
      await db.orm.public.StylistProfile.upsert({
        create: { userId: createdUser.id, ...user.stylistProfile },
        update: user.stylistProfile,
        conflictOn: { userId: createdUser.id },
      });
    }

    if (user.customerProfile) {
      await db.orm.public.CustomerProfile.upsert({
        create: { userId: createdUser.id, ...user.customerProfile },
        update: user.customerProfile,
        conflictOn: { userId: createdUser.id },
      });
    }
  }

  console.log('User seeding end!!!');
};