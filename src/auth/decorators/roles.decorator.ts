import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Marks a route with the roles allowed to call it. Checked by RolesGuard
 * against the roles carried in the access token (any-of match).
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
