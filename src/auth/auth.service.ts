import {
  BadRequestException,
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
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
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
    const phone = dto.phone?.trim();

    // Both identifiers are unique columns; check them up front so the
    // caller gets the right message instead of a generic constraint error.
    const existingPhone = await this.userService.findByIdentifier(phone);
    if (existingPhone) {
      throw new ConflictException('Phone number already exists');
    }
    if (email) {
      const existingEmail = await this.userService.findByIdentifier(email);
      if (existingEmail) {
        throw new ConflictException('Email already exists');
      }
    }

    const hashedPassword = await argon2.hash(dto.password);
    const username = dto?.username?.trim() ?? dto.name.trim().toLowerCase().replace(/\s+/g, '');

    // One transaction: user + CustomerProfile + customer role, so the
    // account is usable for booking from the moment it exists.
    const user = await this.userService.registerCustomer({
      email,
      phone,
      username,
      name: dto.name.trim(),
      password: hashedPassword,
    });
    try {
      await this.otpService.generate(phone, OtpPurpose.members.PHONE_VERIFICATION);
    } catch (error) {
      if (!(error instanceof BadRequestException)) {
        throw error;
      }
      // Cooldown hit: a valid code is already on its way for this phone.
    }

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
    const email = dto.email?.trim().toLowerCase();
    const phone = dto.phone?.trim();
    if(email && phone){
      throw new BadRequestException('Please provide only one of email or phone number');
    }
    const identi = email ? email : phone ;
    if(!identi) {
      throw new BadRequestException('Please provide either email or phone number');
    }
    const user = await this.userService.findByIdentifier(identi);
    if (!user || !user.password) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.phoneVerifiedAt) {
      throw new UnauthorizedException(
        'Please verify your phone number first',
      );
    }
    const isPasswordValid = await argon2.verify(
      user.password,
      dto.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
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

  /**
   * Sends the phone-verification OTP (POST /auth/phone/request-otp).
   *
   * Registration has usually just sent the same code, so a resend that lands
   * inside the 60s cooldown is answered with success instead of an error — the
   * code already on its way is still valid. The response is identical whether
   * or not a code was actually sent, so the endpoint cannot be used to probe
   * which phone numbers have unverified accounts.
   */
  async requestPhoneVerification(phoneRaw: string) {
    const phone = phoneRaw.trim();
    const user = await this.userService.findByPhone(phone);

    if (user && !user.phoneVerifiedAt) {
      try {
        await this.otpService.generate(
          phone,
          OtpPurpose.members.PHONE_VERIFICATION,
        );
      } catch (error) {
        if (!(error instanceof BadRequestException)) {
          throw error;
        }
        // Cooldown: a valid code was already sent within the last minute.
      }
    }

    return {
      message:
        'A verification code has been sent.',
    };
  }

  /**
   * Step 1 of password reset (POST /auth/forgot-password). Sends an OTP over
   * SMS when the account exists. The response is identical either way, and the
   * resend cooldown is swallowed, so the endpoint cannot be used to probe which
   * phone numbers have accounts.
   */
  async forgotPassword(phoneRaw: string) {
    const phone = phoneRaw.trim();
    const user = await this.userService.findByPhone(phone);

    if (user) {
      try {
        await this.otpService.generate(
          phone,
          OtpPurpose.members.PASSWORD_RESET,
        );
      } catch (error) {
        if (!(error instanceof BadRequestException)) {
          throw error;
        }
        // Resend throttled: still answer with the generic response.
      }
    }

    return {
      message:
        'If an account with that phone number exists, a verification code has been sent.',
    };
  }

  /**
   * Step 2 of password reset (POST /auth/reset-password). Verifies the OTP,
   * stores the new argon2 hash, marks the phone verified (the OTP proves
   * possession of the SIM) and revokes every existing session by clearing the
   * stored refresh token.
   */
  async resetPassword(dto: ResetPasswordDto) {
    const phone = dto.phone.trim();
    // Hash outside the transaction: argon2 is deliberately slow.
    const hashedPassword = await argon2.hash(dto.password);

    await db.transaction(async (tx) => {
      const user = await tx.orm.public.User.whereUnique({ phone })
        .forUpdate()
        .first();
      if (!user) {
        throw new UnauthorizedException('Invalid OTP');
      }

      const otpResult = await this.otpService.verify(
        tx,
        phone,
        dto.code,
        OtpPurpose.members.PASSWORD_RESET,
      );
      if (otpResult === 'invalid') {
        throw new UnauthorizedException('Invalid OTP');
      }

      await tx.orm.public.User.whereUnique({ id: user.id }).update({
        password: hashedPassword,
        phoneVerifiedAt: user.phoneVerifiedAt ?? new Date(),
        refreshToken: null,
      });
    });

    return { message: 'Password has been reset successfully. Please log in.' };
  }

  /** Step 1 of phone change (POST /auth/phone/change/request-otp). */
  async requestPhoneChange(userId: number, newPhoneRaw: string) {
    const newPhone = newPhoneRaw.trim();
    const user = await this.userService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Access denied');
    }
    if (user.phone === newPhone) {
      throw new BadRequestException(
        'New phone number must be different from the current one',
      );
    }

    const existing = await this.userService.findByPhone(newPhone);
    if (existing) {
      throw new ConflictException('Phone number is already in use');
    }

    await this.otpService.generate(newPhone, OtpPurpose.members.PHONE_CHANGE);

    return {
      message: 'Verification code sent to your new phone number.',
    };
  }

  /**
   * Step 2 of phone change (POST /auth/phone/change/verify-otp). The OTP goes
   * to the new number, so verifying it both proves ownership and authorizes the
   * swap. Returns fresh tokens because the access token embeds the phone.
   */
  async changePhone(userId: number, newPhoneRaw: string, code: string) {
    const newPhone = newPhoneRaw.trim();

    await db.transaction(async (tx) => {
      const user = await tx.orm.public.User.whereUnique({ id: userId })
        .forUpdate()
        .first();
      if (!user) {
        throw new UnauthorizedException('Access denied');
      }
      if (user.phone === newPhone) {
        throw new BadRequestException(
          'New phone number must be different from the current one',
        );
      }

      const otpResult = await this.otpService.verify(
        tx,
        newPhone,
        code,
        OtpPurpose.members.PHONE_CHANGE,
      );
      if (otpResult === 'invalid') {
        throw new UnauthorizedException('Invalid OTP');
      }

      try {
        await tx.orm.public.User.whereUnique({ id: userId }).update({
          phone: newPhone,
          phoneVerifiedAt: user.phoneVerifiedAt ?? new Date(),
        });
      } catch (error: unknown) {
        const { sqlState } = error as { sqlState?: unknown };
        if (sqlState === '23505') {
          // Another account claimed the number between request and verify.
          throw new ConflictException('Phone number is already in use');
        }
        throw error;
      }
    });

    const updatedUser = await this.userService.findById(userId);
    if (!updatedUser) {
      throw new UnauthorizedException('Access denied');
    }
    return this.generateTokens(updatedUser);
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.userService.findById(userId);
    if (!user?.password) {
      throw new UnauthorizedException('Access denied');
    }

    const matches = await argon2.verify(user.password, dto.currentPassword);
    if (!matches) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    const password = await argon2.hash(dto.newPassword);
    await db.orm.public.User.where({ id: userId }).update({ password });

    return { message: 'Password updated successfully' };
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
