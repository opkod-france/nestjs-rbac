// Module
export { RbacModule } from './rbac.module';
export { MODULE_OPTIONS_TOKEN } from './rbac.module-definition';

// Service
export { RbacService } from './rbac.service';

// Interfaces
export {
  RbacModuleOptions,
  RbacCacheOptions,
} from './interfaces/rbac-options.interface';
export { RbacUserRepository } from './interfaces/rbac-user-repository.interface';

// Guards
export { PermissionsGuard } from './guards/permissions.guard';
export { RolesGuard } from './guards/roles.guard';

// Decorators
export { RequirePermissions } from './decorators/require-permissions.decorator';
export { RequireRoles } from './decorators/require-roles.decorator';

// Events
export {
  AccessDeniedEvent,
  AccessDeniedReason,
} from './events/access-denied.event';

// Constants
export {
  RBAC_USER_REPOSITORY,
  RBAC_EVENT_EMITTER,
  REQUIRE_PERMISSIONS_KEY,
  REQUIRE_ROLES_KEY,
} from './constants';
