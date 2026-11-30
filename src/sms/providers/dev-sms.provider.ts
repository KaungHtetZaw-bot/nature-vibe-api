import { Injectable, Logger } from "@nestjs/common"

@Injectable()
export class DevSmsProvider{
    private readonly logger = new Logger(DevSmsProvider.name)

    async send(phone:string,message:string):Promise<void>{
        this.logger.debug(`
            ============================
            DEV SMS
            To: ${phone}
            Message: ${message}
            ============================
        `)
    }
}