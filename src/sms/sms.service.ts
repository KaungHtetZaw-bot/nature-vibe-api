import { Injectable } from '@nestjs/common';
import { DevSmsProvider } from './providers/dev-sms.provider.js';

@Injectable()
export class SmsService {
    constructor(private readonly devSmsProvider:DevSmsProvider){}

    async sendOtp(phone:string, code:string):Promise<void>{
        await this.devSmsProvider.send(phone,`Your verification code is ${code}`)
    }
}
