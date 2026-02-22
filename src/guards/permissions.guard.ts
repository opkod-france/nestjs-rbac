import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { REQUIRE_PERMISSIONS_KEY } from '../constants';
import { RbacService } from '../rbac.service';
import { AccessDeniedEvent } from '../events/access-denied.event';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbacService: RbacService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRE_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest();
    const userId = this.rbacService.extractUserId(request);
    const handler = `${context.getClass().name}.${context.getHandler().name}`;

    if (!userId) {
      this.rbacService.emitEvent(
        'rbac.access_denied',
        new AccessDeniedEvent(undefined, 'no_user', required, handler),
      );
      throw new ForbiddenException('No authenticated user');
    }

    const permissions = await this.rbacService.getPermissions(userId);

    if (!this.rbacService.hasAllPermissions(permissions, required)) {
      this.rbacService.emitEvent(
        'rbac.access_denied',
        new AccessDeniedEvent(
          userId,
          'missing_permissions',
          required,
          handler,
        ),
      );
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}
