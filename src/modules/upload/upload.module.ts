import { Module } from '@nestjs/common';
import { UploadService } from './upload.service.js';
import { UploadController } from './upload.controller.js';
import { LocalStorageProvider } from './providers/local-storage.provider.js';
import { STORAGE_PROVIDER } from './providers/storage.provider.js';

@Module({
  controllers: [UploadController],
  providers: [
    UploadService,
    {
      provide: STORAGE_PROVIDER,
      useClass: LocalStorageProvider,
    },
  ],
  exports: [UploadService],
})
export class UploadModule {}
