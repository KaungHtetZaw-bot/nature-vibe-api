import { ConflictException, Injectable } from '@nestjs/common';
import { db } from '../prisma/db.js';

export interface CreateUserData {
  email?: string;
  username: string;
  name: string;
  password: string;
  phone:string
}

@Injectable()
export class UserService {
  async findByPhone(phone: string) {
    return db.orm.public.User.whereUnique({ phone })
      .include('roles', (roles) => roles.select('name'))
      .first();
  }

  async findById(id: number) {
    return db.orm.public.User.whereUnique({ id })
      .include('roles', (roles) => roles.select('name'))
      .first();
  }

  async updateRefreshToken(id: number, refreshToken: string | null) {
    return db.orm.public.User.where({ id }).update({ refreshToken });
  }

  async create(data: CreateUserData) {
    try {
      return await db.orm.public.User.create(data);
    } catch (error: unknown) {
      const { sqlState, constraint } = error as {
        sqlState?: unknown;
        constraint?: unknown;
      };

      if (sqlState === '23505' || typeof constraint === 'string') {
        throw new ConflictException(
          constraint === 'User_username_key'
            ? 'Username already exists'
            : 'Email already exists',
        );
      }

      throw error;
    }
  }

  /** Idempotent: makes sure a role row exists before it is connected. */
  async ensureRole(name: string) {
    await db.orm.public.Role.createAll([{ name }], { onConflict: 'skip' });
  }

  async assignRole(userId: number, roleName: string) {
    await this.ensureRole(roleName);
    await db.orm.public.User.where({ id: userId }).update({
      roles: (roles) => roles.connect({ name: roleName }),
    });
  }

  /** Admin-only listing: user profiles with role names, no credentials. */
  async listAllWithRoles() {
    const users = await db.orm.public.User.include('roles', (roles) =>
      roles.select('name'),
    ).all();

    return users.map((user) => ({
      id: user.id,
      email: user.email,
      username: user.username,
      name: user.name,
      roles: user.roles.map((role) => role.name),
      createdAt: user.createdAt,
    }));
  }
}