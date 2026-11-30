import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { StringValue } from 'ms';
import { UserService } from '../users/user.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import type { JwtPayload } from './strategies/jwt/jwt.strategy.js';
import { OtpService } from '../otp/otp.service.js';
import { db } from '../prisma/db.js';

interface TokenUser {
  id: number;
  email?: string | null;
  phone:string;
  name: string;
  roles: { name: string }[];
}

const DEFAULT_ROLE = 'customer';
const { OtpPurpose } = db.enums.public

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly otpService: OtpService,
  ) {}

  async register(dto: RegisterDto) {
    const email = dto?.email?.trim().toLowerCase();
    const phone = dto.phone.trim()
    const existingUser = await this.userService.findByPhone(phone);

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    const hashedPassword = await argon2.hash(dto.password);

    const user = await this.userService.create({
      email,
      phone,
      username: dto.username.trim(),
      name: dto.name.trim(),
      password: hashedPassword,
    });
    await this.otpService.generate(phone,OtpPurpose.members.PHONE_VERIFICATION);


    // assignRole ensures the role row exists before connecting it.
    await this.userService.assignRole(user.id, DEFAULT_ROLE);

    return {
      message: 'Registration successful.Please verify your phone number.',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        roles: [DEFAULT_ROLE],
      },
    };
  }

  async login(dto: LoginDto) {
    // const email = dto?.email?.trim().toLowerCase();
    const phone = dto.phone.trim()
    const user = await this.userService.findByPhone(phone);

    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await argon2.verify(user.password, dto.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.phoneVerifiedAt) {
      throw new UnauthorizedException('Please verify your phone number first');
    }

    return this.generateTokens(user);
  }

  async verifyPhone(phone: string, code: string) {
    const outcome = await db.transaction(async (tx) => {
      const user = await tx.orm.public.User.whereUnique({ phone }).forUpdate().first();
      if (!user) {
        throw new UnauthorizedException('Phone verification failed');
      }

      if (user.phoneVerifiedAt) {
        throw new ConflictException('Phone number is already verified');
      }

      const otpResult = await this.otpService.verify(
        tx,
        phone,
        code,
        OtpPurpose.members.PHONE_VERIFICATION,
      );
      if (otpResult === 'invalid') {
        return false;
      }

      await tx.orm.public.User.whereUnique({ phone }).update({
        phoneVerifiedAt: new Date(),
      });
      return true;
    });

    if (!outcome) {
      throw new UnauthorizedException('Invalid OTP');
    }
    const updatedUser = await this.userService.findByPhone(phone);
    if (!updatedUser) {
      throw new UnauthorizedException('Phone verification failed');
    }
    return this.generateTokens(updatedUser);
  }

  async refreshTokens(userId: number, refreshToken: string) {
    const user = await this.userService.findById(userId);

    if (!user || !user.refreshToken) {
      throw new UnauthorizedException('Access denied');
    }

    const matches = await argon2.verify(user.refreshToken, refreshToken);

    if (!matches) {
      // Token reuse: the stored token no longer matches what the client
      // presented, so revoke it and force a fresh login.
      await this.userService.updateRefreshToken(userId, null);
      throw new UnauthorizedException('Access denied');
    }

    return this.generateTokens(user);
  }

  async logout(userId: number) {
    await this.userService.updateRefreshToken(userId, null);

    return { message: 'Logged out successfully' };
  }

  /** Profile for GET /auth/me — roles are freshly read from the database. */
  async me(userId: number) {
    const user = await this.userService.findById(userId);

    if (!user) {
      throw new UnauthorizedException('Access denied');
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      name: user.name,
      roles: user.roles.map((role) => role.name),
      createdAt: user.createdAt,
    };
  }

  private async generateTokens(user: TokenUser) {
    const roleNames = user.roles.map((role) => role.name);
    const payload: JwtPayload = {
      sub: user.id,
      email: user?.email ?? "",
      phone: user.phone,
      roles: roleNames,
    };
    const refreshPayload: JwtPayload = { ...payload, type: 'refresh' };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(refreshPayload, {
        secret: process.env['JWT_REFRESH_SECRET'],
        expiresIn: (process.env['JWT_REFRESH_EXPIRES_IN'] ??
          '7d') as StringValue,
      }),
    ]);

    // Store only the hash so a database leak never exposes usable tokens.
    await this.userService.updateRefreshToken(
      user.id,
      await argon2.hash(refreshToken),
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        roles: roleNames,
      },
    };
  }
}
