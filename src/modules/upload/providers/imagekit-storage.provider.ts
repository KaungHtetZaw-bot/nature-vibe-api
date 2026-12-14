import ImageKit, { toFile } from '@imagekit/nodejs';
import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import type { StorageProvider } from './storage.provider.js';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const ALLOWED_FOLDERS = new Set([
  'avatars',
  'categories',
  'services',
  'service-variants',
]);

@Injectable()
export class ImageKitStorageProvider implements StorageProvider {
  private readonly client = new ImageKit({
    privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  });

  private readonly rootFolder = process.env.IMAGEKIT_ROOT_FOLDER?.trim() || 'nature-vibe';

  async upload(file: Express.Multer.File, folder: string): Promise<string> {
    if (!ALLOWED_FOLDERS.has(folder)) {
      throw new BadRequestException('Invalid upload folder');
    }

    const extension = EXTENSION_BY_MIME[file.mimetype];
    if (!extension) {
      throw new BadRequestException('Unsupported image type');
    }

    const fileName = `${randomUUID()}${extension}`;
    const response = await this.client.files.upload({
      file: await toFile(file.buffer, fileName),
      fileName,
      folder: `/${this.rootFolder}/${folder}`,
      useUniqueFileName: false,
    });

    if (!response.url) {
      throw new Error('ImageKit did not return an image URL');
    }

    return response.url;
  }

  async delete(fileId: string): Promise<void> {
    if (!fileId.trim()) {
      throw new BadRequestException('Invalid file ID');
    }

    await this.client.files.delete(fileId);
  }
}
