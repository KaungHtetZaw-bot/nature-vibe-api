import { ConflictException, Injectable } from '@nestjs/common';
import { db } from '../prisma/db.js';

export interface CreateUserData {
  email: string;
  name: string;
  password: string;
}

@Injectable()
export class UserService {
  async findByEmail(email: string) {
    return db.orm.public.User.whereUnique({ email }).first();
  }

  async findById(id: number) {
    return db.orm.public.User.whereUnique({ id }).first();
  }

  async updateRefreshToken(id: number, refreshToken: string | null) {
    return db.orm.public.User.where({ id }).update({ refreshToken });
  }

  async create(data: CreateUserData) {
    try {
      return await db.orm.public.User.create(data);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';

      if (code.includes('UNIQUE') || code.includes('23505') || code.includes('P2002')) {
        throw new ConflictException('Email already exists');
      }

      throw error;
    }
  }
}