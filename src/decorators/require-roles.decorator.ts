import { SetMetadata } from '@nestjs/common';
import { REQUIRE_ROLES_KEY } from '../constants';

export const RequireRoles = (...roles: string[]) =>
  SetMetadata(REQUIRE_ROLES_KEY, roles);
