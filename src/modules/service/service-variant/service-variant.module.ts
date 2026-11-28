import { Module } from '@nestjs/common';
import { ServiceVariantService } from './service-variant.service.js';
import { ServiceVariantController } from './service-variant.controller.js';

@Module({
  controllers: [ServiceVariantController],
  providers: [ServiceVariantService],
})
export class ServiceVariantModule {}
