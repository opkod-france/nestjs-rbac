export abstract class RbacUserRepository {
  abstract getRolesForUser(userId: string): Promise<string[]>;
  abstract getPermissionsForRoles(roles: string[]): Promise<string[]>;
}
