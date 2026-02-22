import { Inject, Injectable, Optional } from '@nestjs/common';
import { RBAC_EVENT_EMITTER, RBAC_USER_REPOSITORY } from './constants';
import { MODULE_OPTIONS_TOKEN } from './rbac.module-definition';
import { RbacModuleOptions } from './interfaces/rbac-options.interface';
import { RbacUserRepository } from './interfaces/rbac-user-repository.interface';

interface CacheEntry {
  roles: string[];
  permissions: string[];
  expiresAt: number;
}

@Injectable()
export class RbacService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly ttl: number;

  constructor(
    @Inject(RBAC_USER_REPOSITORY)
    private readonly repository: RbacUserRepository,
    @Inject(MODULE_OPTIONS_TOKEN)
    private readonly options: RbacModuleOptions,
    @Optional()
    @Inject(RBAC_EVENT_EMITTER)
    private readonly eventEmitter?: { emit: (event: string, payload: unknown) => void },
  ) {
    this.ttl = options.cache?.ttl ?? 0;
  }

  async getRoles(userId: string): Promise<string[]> {
    const cached = this.getCachedEntry(userId);
    if (cached) return cached.roles;

    const roles = await this.repository.getRolesForUser(userId);
    this.setCachedRoles(userId, roles);
    return roles;
  }

  async getPermissions(userId: string): Promise<string[]> {
    const cached = this.getCachedEntry(userId);
    if (cached && cached.permissions.length > 0) return cached.permissions;

    const roles = await this.getRoles(userId);
    const permissions = await this.repository.getPermissionsForRoles(roles);
    this.setCachedPermissions(userId, permissions);
    return permissions;
  }

  hasAllPermissions(userPermissions: string[], required: string[]): boolean {
    return required.every((p) => userPermissions.includes(p));
  }

  hasAllRoles(userRoles: string[], required: string[]): boolean {
    return required.every((r) => userRoles.includes(r));
  }

  invalidateCache(userId: string): void {
    this.cache.delete(userId);
  }

  emitEvent(event: string, payload: unknown): void {
    this.eventEmitter?.emit(event, payload);
  }

  extractUserId(request: unknown): string | undefined {
    if (this.options.userIdExtractor) {
      return this.options.userIdExtractor(request);
    }
    const req = request as { user?: { sub?: string } };
    return req.user?.sub;
  }

  private getCachedEntry(userId: string): CacheEntry | undefined {
    if (this.ttl <= 0) return undefined;
    const entry = this.cache.get(userId);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(userId);
      return undefined;
    }
    return entry;
  }

  private setCachedRoles(userId: string, roles: string[]): void {
    if (this.ttl <= 0) return;
    this.cache.set(userId, {
      roles,
      permissions: [],
      expiresAt: Date.now() + this.ttl,
    });
  }

  private setCachedPermissions(
    userId: string,
    permissions: string[],
  ): void {
    if (this.ttl <= 0) return;
    const existing = this.cache.get(userId);
    if (existing) {
      existing.permissions = permissions;
    }
  }
}
