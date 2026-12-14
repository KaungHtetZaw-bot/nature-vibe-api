import { Injectable, BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import type { StorageProvider } from './storage.provider.js';

@Injectable()
export class LocalStorageProvider implements StorageProvider {
  private readonly uploadRoot = resolve(process.cwd(), 'uploads/images');

  /**
   * The extension is derived from the validated mimetype, never from the
   * client-supplied filename: a file named "x.html" would otherwise be stored
   * with an .html extension and served as text/html (stored XSS), even though
   * its content passed the image magic-number check.
   */
  private static readonly EXTENSION_BY_MIME: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
  };

  async upload(
    file: Express.Multer.File,
    folder: string,
  ): Promise<string> {
    const allowedFolders = [
      'avatars',
      'categories',
      'services',
      'service-variants',
    ];

    if (!allowedFolders.includes(folder)) {
      throw new BadRequestException('Invalid upload folder');
    }

    const extension = LocalStorageProvider.EXTENSION_BY_MIME[file.mimetype];
    if (!extension) {
      throw new BadRequestException('Unsupported image type');
    }

    const filename = `${randomUUID()}${extension}`;

    const uploadDirectory = join(this.uploadRoot, folder);

    await mkdir(uploadDirectory, { recursive: true });

    const filePath = join(uploadDirectory, filename);

    await writeFile(filePath, file.buffer);

    return `/uploads/images/${folder}/${filename}`;
  }

  async delete(filePath: string): Promise<void> {
    const absolutePath = resolve(process.cwd(), filePath.replace(/^\/+/, ''));

    const allowedRoot = resolve(this.uploadRoot);

    if (
      absolutePath !== allowedRoot &&
      !absolutePath.startsWith(`${allowedRoot}/`)
    ) {
      throw new BadRequestException('Invalid file path');
    }

    try {
      await unlink(absolutePath);
    } catch (error) {
      // Deleting an already-gone file is a no-op, not an error.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
