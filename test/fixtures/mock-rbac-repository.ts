import { RbacUserRepository } from '../../src/interfaces/rbac-user-repository.interface';

export class MockRbacRepository extends RbacUserRepository {
  private userRoles = new Map<string, string[]>();
  private rolePermissions = new Map<string, string[]>();

  seedUserRoles(userId: string, roles: string[]): void {
    this.userRoles.set(userId, roles);
  }

  seedRolePermissions(role: string, permissions: string[]): void {
    this.rolePermissions.set(role, permissions);
  }

  async getRolesForUser(userId: string): Promise<string[]> {
    return this.userRoles.get(userId) ?? [];
  }

  async getPermissionsForRoles(roles: string[]): Promise<string[]> {
    const perms = new Set<string>();
    for (const role of roles) {
      for (const perm of this.rolePermissions.get(role) ?? []) {
        perms.add(perm);
      }
    }
    return [...perms];
  }
}
