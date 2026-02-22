import { RbacUserRepository } from './rbac-user-repository.interface';

export interface RbacCacheOptions {
  ttl: number;
}

export interface RbacModuleOptions {
  repository?: RbacUserRepository;
  userIdExtractor?: (request: unknown) => string | undefined;
  cache?: RbacCacheOptions;
}
