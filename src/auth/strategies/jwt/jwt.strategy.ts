import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

export interface JwtPayload {
  sub: number;
  email?: string;
  phone:string;
  /** Role names — read from the token, never from the DB, by RolesGuard. */
  roles?: string[];
  type?: 'refresh';
}

export interface AuthenticatedUser {
  userId: number;
  email?: string;
  phone: string;
  roles: string[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env['JWT_SECRET']!,
    });
  }

  validate(payload: JwtPayload): AuthenticatedUser {
    return {
      userId: payload.sub,
      email: payload?.email ?? "",
      phone: payload.phone,
      roles: payload.roles ?? [],
    };
  }
}
