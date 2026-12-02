import { Inject, Injectable } from '@nestjs/common';
import {
  STORAGE_PROVIDER,
  type StorageProvider,
} from './providers/storage.provider.js';

@Injectable()
export class UploadService {
    constructor(
        @Inject(STORAGE_PROVIDER)
        private readonly storage: StorageProvider,
    ) {}

  async upload(
    file: Express.Multer.File,
    folder: string,
  ): Promise<string> {
    return this.storage.upload(file, folder);
  }

  async delete(filePath: string): Promise<void> {
    return this.storage.delete(filePath);
  }
}
