import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { SmsService } from '../sms/sms.service.js';
import { db, type Tx } from '../prisma/db.js';

const { OtpPurpose } = db.enums.public;
type OtpPurposeValue =
  (typeof OtpPurpose.members)[keyof typeof OtpPurpose.members];

@Injectable()
export class OtpService {
    private readonly otpSecret:string
    constructor(
        private readonly configService:ConfigService,
        private readonly smsService:SmsService
    ){
        const secret = this.configService.get<string>('OTP_SECRET');
        if (!secret || secret.length < 32) {
            throw new Error('OTP_SECRET must be at least 32 characters');
        }
        this.otpSecret = secret
    }
    private hashOtp(phone: string, code: string, purpose:OtpPurposeValue): string {
        return createHmac('sha256', this.otpSecret)
        .update(`${phone}:${purpose}:${code}`)
        .digest('hex');
    }

    async generate(phone:string,purpose: OtpPurposeValue,):Promise<void>{
        const code = randomInt(100000, 1000000).toString()
        const codeHash = this.hashOtp(phone,code,purpose)
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 2 * 60 * 1000);

        const existing = await db.orm.public.OtpChallenge.whereUnique({phone,purpose}).first()
        if (
            existing &&
            now.getTime() - existing.requestedAt.getTime() < 60_000
        ) {
            throw new BadRequestException(
                'Please wait before requesting another OTP',
            );
        }
        await db.orm.public.OtpChallenge.upsert({
            create:{
                phone,
                codeHash,
                expiresAt,
                purpose,
                requestedAt: now,
                attempts: 0,
                verifiedAt: null,
            },
            update:{
                codeHash,
                purpose,
                expiresAt,
                requestedAt: now,
                attempts: 0,
                verifiedAt: null,
            },
            conflictOn:{phone,purpose}
        })
        await this.smsService.sendOtp(phone,code)
    }

    async verify(tx: Tx, phone: string, code: string, purpose:OtpPurposeValue):Promise<'verified' | 'invalid'>{
        const challenge = await tx.orm.public.OtpChallenge.whereUnique({phone,purpose}).forUpdate().first()

        if (!challenge) {
            throw new UnauthorizedException('Invalid OTP');
        }
        if (challenge.verifiedAt) {
            throw new UnauthorizedException('OTP has already been used');
        }
        const now = new Date()

        if (challenge.expiresAt <= now) {
            throw new UnauthorizedException('OTP has expired');
        }

        if (challenge.attempts >= 5) {
            throw new UnauthorizedException('Too many attempts');
        }

        const inputHash = Buffer.from(this.hashOtp(phone, code, purpose), 'hex');
        const storedHash = Buffer.from(challenge.codeHash, 'hex');

        const isValid =
        inputHash.length === storedHash.length &&
        timingSafeEqual(inputHash, storedHash);

        if(!isValid) {
            await tx.orm.public.OtpChallenge.whereUnique({phone,purpose}).update({
                attempts: challenge.attempts + 1,
            })
            return 'invalid'
        }

        await tx.orm.public.OtpChallenge
        .whereUnique({ phone, purpose })
        .update({
            verifiedAt: now,
        });

        return 'verified'
    }
}
