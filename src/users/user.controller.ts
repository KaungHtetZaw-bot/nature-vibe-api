import {
  Body,
  Controller,
  FileTypeValidator,
  Get,
  MaxFileSizeValidator,
  ParseFilePipe,
  Patch,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles/roles.guard.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateAccountDto } from './dto/update-account.dto.js';
import { UserService } from './user.service.js';

const MAX_AVATAR_SIZE = 5 * 1024 * 1024;

interface AuthenticatedRequest extends Request {
  user: { userId: number; email: string; roles: string[] };
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  /** Admin-only: every user profile. */
  @Roles('admin')
  @Get()
  list() {
    return this.userService.listAllWithRoles();
  }

  /**
   * Any signed-in user: their own account — credentials stripped, roles and
   * the profile row(s) that match them. No roles decorator, so authentication
   * alone is enough, exactly like `GET /users/staff`.
   */
  @Get('me')
  me(@Req() req: AuthenticatedRequest) {
    return this.userService.getMe(req.user.userId);
  }

  @Patch('me/account')
  updateMeAccount(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.userService.updateMeAccount(req.user.userId, dto);
  }

  @Patch('me/avatar')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_SIZE } }),
  )
  updateMeAvatar(
    @Req() req: AuthenticatedRequest,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_AVATAR_SIZE }),
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ) {
    return this.userService.updateMeAvatar(req.user.userId, file);
  }

  /**
   * Any signed-in user: partial update of their own profile row(s). Which
   * rows are written follows the roles, so the body is one optional-field
   * DTO and non-applicable fields are ignored rather than rejected.
   */
  @Patch('me/profile')
  updateMeProfile(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.userService.updateMeProfile(req.user.userId, dto);
  }

  /**
   * Any signed-in user: the stylists they can book. Lives here rather than
   * behind `@Roles('admin')` because customers need it to create a booking —
   * no roles decorator means authentication alone is enough.
   */
  @Get('staff')
  listStaff() {
    return this.userService.listStaff();
  }
}
