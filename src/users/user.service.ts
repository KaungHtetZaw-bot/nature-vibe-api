import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { db } from '../prisma/db.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { UpdateAccountDto } from './dto/update-account.dto.js';
import { UploadService } from '../modules/upload/upload.service.js';

export interface CreateUserData {
  email?: string;
  username: string;
  name: string;
  password: string;
  phone:string
}

@Injectable()
export class UserService {
  constructor(private readonly uploadService: UploadService) {}

  async findByPhone(phone: string) {
    return db.orm.public.User.whereUnique({ phone })
      .include('roles', (roles) => roles.select('name'))
      .first();
  }

  /**
   * Login lookup: one predicate over both unique columns, so the same call
   * answers for an email or a phone number. (`findByPhone` reads only the
   * `phone` column — an email passed to it never matched.)
   */
  async findByIdentifier(identifier: string) {
    const value = identifier.trim();

    return db.orm.public.User.where((user, tools) =>
      tools.fns.or(user.phone.eq(value), user.email.eq(value)),
    )
      .include('roles', (roles) => roles.select('name'))
      .first();
  }

  async findById(id: number) {
    return db.orm.public.User.whereUnique({ id })
      .include('roles', (roles) => roles.select('name'))
      .include('customerProfile')
      .include('stylistProfile')
      .include('staffProfile')
      .include('adminProfile')
      .first();
  }

  async updateRefreshToken(id: number, refreshToken: string | null) {
    return db.orm.public.User.where({ id }).update({ refreshToken });
  }

  async updateMeAccount(userId: number, dto: UpdateAccountDto) {
    const data = Object.fromEntries(
      Object.entries(dto).map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() || null : value,
      ]),
    );

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No account fields provided');
    }

    try {
      await db.orm.public.User.where({ id: userId }).update(data);
    } catch (error: unknown) {
      const constraint = (error as { constraint?: unknown }).constraint;
      if (constraint === 'User_phone_key') {
        throw new ConflictException('Phone number already exists');
      }
      if (constraint === 'User_username_key') {
        throw new ConflictException('Username already exists');
      }
      if (constraint === 'User_email_key') {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }

    return this.getMe(userId);
  }

  async updateMeAvatar(userId: number, file: Express.Multer.File) {
    const avatar = await this.uploadService.upload(file, 'avatars');
    return this.updateMeProfile(userId, { avatar });
  }

  /**
   * GET /users/me — the signed-in user with credentials stripped, roles read
   * fresh from the database, and the profile rows those roles call for:
   * admin → AdminProfile, staff → StaffProfile + StylistProfile, customer →
   * CustomerProfile. Several roles at once simply contribute several entries.
   */
  async getMe(userId: number) {
    const user = await this.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const roleNames = user.roles.map((role) => role.name);
    const {
      password: _password,
      refreshToken: _refreshToken,
      roles: _roles,
      adminProfile,
      staffProfile,
      stylistProfile,
      customerProfile,
      ...basic
    } = user;

    return {
      ...basic,
      roles: roleNames,
      profiles: {
        ...(roleNames.includes('admin') ? { admin: adminProfile } : {}),
        ...(roleNames.includes('staff')
          ? { staff: staffProfile, stylist: stylistProfile }
          : {}),
        ...(roleNames.includes('customer') ? { customer: customerProfile } : {}),
      },
    };
  }

  /**
   * PATCH /users/me/profile — upserts the profile row(s) the caller's roles
   * own, applying only the fields that belong to each row: admin →
   * AdminProfile, staff → StaffProfile + StylistProfile, customer →
   * CustomerProfile. Returns the same shape as `getMe`.
   */
  async updateMeProfile(userId: number, dto: UpdateProfileDto) {
    const user = await this.findById(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const roleNames = user.roles.map((role) => role.name);
    const hasAdmin = roleNames.includes('admin');
    const hasStaff = roleNames.includes('staff');
    const hasCustomer = roleNames.includes('customer');

    if (!hasAdmin && !hasStaff && !hasCustomer) {
      throw new ForbiddenException('Your account has no profile to update');
    }

    // The ValidationPipe's `whitelist` leaves every known key on the DTO,
    // undefined and all, so "provided" means "actually present in the body".
    const provided = Object.keys(dto).filter(
      (key) => dto[key as keyof UpdateProfileDto] !== undefined,
    );
    if (provided.length === 0) {
      throw new BadRequestException('No profile fields provided');
    }

    // Only the fields each row actually has; the rest are ignored, so one
    // DTO can serve every role.
    const adminData = hasAdmin
      ? {
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.department !== undefined ? { department: dto.department } : {}),
          ...(dto.hireDate === undefined
            ? {}
            : { hireDate: dto.hireDate === null ? null : new Date(dto.hireDate) }),
        }
      : {};
    const staffData = hasStaff
      ? {
          ...(dto.position !== undefined ? { position: dto.position } : {}),
          ...(dto.department !== undefined ? { department: dto.department } : {}),
          ...(dto.hireDate === undefined
            ? {}
            : { hireDate: dto.hireDate === null ? null : new Date(dto.hireDate) }),
        }
      : {};
    const stylistData = hasStaff
      ? {
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
          ...(dto.experienceYears !== undefined
            ? { experienceYears: dto.experienceYears }
            : {}),
          ...(dto.specialization !== undefined
            ? { specialization: dto.specialization }
            : {}),
          ...(dto.isAvailable !== undefined ? { isAvailable: dto.isAvailable } : {}),
          ...(dto.avatar !== undefined ? { avatar: dto.avatar } : {}),
        }
      : {};
    const customerData = hasCustomer
      ? {
          ...(dto.dateOfBirth === undefined
            ? {}
            : {
                dateOfBirth:
                  dto.dateOfBirth === null ? null : new Date(dto.dateOfBirth),
              }),
          ...(dto.gender !== undefined ? { gender: dto.gender } : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.avatar !== undefined ? { avatar: dto.avatar } : {}),
        }
      : {};

    const nothingApplied = [adminData, staffData, stylistData, customerData].every(
      (data) => Object.keys(data).length === 0,
    );
    if (nothingApplied) {
      throw new BadRequestException(
        `None of these fields apply to your profile: ${provided.join(', ')}`,
      );
    }

    if (hasAdmin) {
      await db.orm.public.AdminProfile.upsert({
        create: { userId, ...adminData },
        update: adminData,
        conflictOn: { userId },
      });
    }

    if (hasStaff) {
      await db.orm.public.StaffProfile.upsert({
        create: { userId, ...staffData },
        update: staffData,
        conflictOn: { userId },
      });
      await db.orm.public.StylistProfile.upsert({
        create: { userId, ...stylistData },
        update: stylistData,
        conflictOn: { userId },
      });
    }

    if (hasCustomer) {
      await db.orm.public.CustomerProfile.upsert({
        create: { userId, ...customerData },
        update: customerData,
        conflictOn: { userId },
      });
    }

    return this.getMe(userId);
  }

  /**
   * Registration path: the user row, their `CustomerProfile` and the
   * customer role are written in one transaction, so an account can never
   * exist without the profile row that `GET /users/me` and booking depend
   * on (`Booking.customerId` points at `CustomerProfile.id`).
   */
  async registerCustomer(data: CreateUserData) {
    try {
      return await db.transaction(
        async (tx) => {
          const user = await tx.orm.public.User.create(data);

          await tx.orm.public.CustomerProfile.create({ userId: user.id });

          await tx.orm.public.Role.createAll([{ name: 'customer' }], {
            onConflict: 'skip',
          });
          await tx.orm.public.User.where({ id: user.id }).update({
            roles: (roles) => roles.connect({ name: 'customer' }),
          });

          return user;
        },
        { isolationLevel: 'ReadCommitted', timeout: 10_000 },
      );
    } catch (error: unknown) {
      const { sqlState, constraint } = error as {
        sqlState?: unknown;
        constraint?: unknown;
      };

      if (sqlState === '23505' || typeof constraint === 'string') {
        if (constraint === 'User_phone_key') {
          throw new ConflictException('Phone number already exists');
        }
        throw new ConflictException(
          constraint === 'User_username_key'
            ? 'Username already exists'
            : 'Email already exists',
        );
      }

      throw error;
    }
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

  /**
   * The stylists a customer can book. Returns **StylistProfile** ids — the
   * foreign key `Booking.stylistId` points at the profile, not the user —
   * for every user carrying a stylist profile. Open to any signed-in user,
   * so the projection carries only the public booking-decision fields (bio,
   * experience, specialization) and nothing private.
   */
  async listStaff() {
    const stylists = await db.orm.public.StylistProfile.include(
      'user',
      (user) => user.select('id', 'name'),
    ).all();

    return stylists
      .filter((stylist) => stylist.isAvailable)
      .map((stylist) => ({
        id: stylist.id,
        name: stylist.user?.name ?? '',
        avatar: stylist.avatar,
        bio: stylist.bio,
        experienceYears: stylist.experienceYears,
        specialization: stylist.specialization,
      }));
  }
}
