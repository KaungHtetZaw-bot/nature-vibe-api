import {
  BadRequestException,
  Body,
  Controller,
  FileTypeValidator,
  MaxFileSizeValidator,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles/roles.guard.js';
import { UploadService } from './upload.service.js';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  @Post('images')
  @UseInterceptors(
    // Multer must enforce the limit itself: without it the whole file is
    // buffered into memory before MaxFileSizeValidator gets to reject it.
    FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_SIZE } }),
  )
  async uploadImage(
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({
            maxSize: MAX_IMAGE_SIZE,
          }),
          new FileTypeValidator({
            fileType: /^image\/(jpeg|png|webp)$/,
          }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body('folder') folder: string,
  ) {
    if (!folder) {
      throw new BadRequestException('Folder is required');
    }

    const imageUrl = await this.uploadService.upload(file, folder);

    return {
      message: 'Image uploaded successfully',
      imageUrl,
    };
  }
}
