import { Test } from '@nestjs/testing';
import { RbacService } from '../src/rbac.service';
import { MODULE_OPTIONS_TOKEN } from '../src/rbac.module-definition';
import { RBAC_EVENT_EMITTER, RBAC_USER_REPOSITORY } from '../src/constants';
import { MockRbacRepository } from './fixtures/mock-rbac-repository';

describe('RbacService', () => {
  let service: RbacService;
  let repository: MockRbacRepository;

  async function createService(ttl = 0) {
    repository = new MockRbacRepository();
    repository.seedUserRoles('user-1', ['admin', 'editor']);
    repository.seedRolePermissions('admin', [
      'article:read',
      'article:write',
      'article:delete',
    ]);
    repository.seedRolePermissions('editor', [
      'article:read',
      'article:write',
    ]);

    const module = await Test.createTestingModule({
      providers: [
        RbacService,
        { provide: RBAC_USER_REPOSITORY, useValue: repository },
        { provide: MODULE_OPTIONS_TOKEN, useValue: { cache: { ttl } } },
        { provide: RBAC_EVENT_EMITTER, useValue: undefined },
      ],
    }).compile();

    service = module.get(RbacService);
  }

  beforeEach(() => createService());

  describe('getRoles', () => {
    it('should return roles for a user', async () => {
      const roles = await service.getRoles('user-1');
      expect(roles).toEqual(['admin', 'editor']);
    });

    it('should return empty array for unknown user', async () => {
      const roles = await service.getRoles('unknown');
      expect(roles).toEqual([]);
    });
  });

  describe('getPermissions', () => {
    it('should call getRolesForUser then getPermissionsForRoles', async () => {
      const getRolesSpy = vi.spyOn(repository, 'getRolesForUser');
      const getPermsSpy = vi.spyOn(repository, 'getPermissionsForRoles');

      await service.getPermissions('user-1');

      expect(getRolesSpy).toHaveBeenCalledWith('user-1');
      expect(getPermsSpy).toHaveBeenCalledWith(['admin', 'editor']);
    });

    it('should return deduplicated permissions', async () => {
      const permissions = await service.getPermissions('user-1');
      expect(permissions).toEqual([
        'article:read',
        'article:write',
        'article:delete',
      ]);
    });
  });

  describe('hasAllPermissions', () => {
    it('should return true when user has all required permissions', () => {
      expect(
        service.hasAllPermissions(
          ['article:read', 'article:write'],
          ['article:read'],
        ),
      ).toBe(true);
    });

    it('should return false when user is missing a permission', () => {
      expect(
        service.hasAllPermissions(['article:read'], ['article:read', 'article:write']),
      ).toBe(false);
    });
  });

  describe('hasAllRoles', () => {
    it('should return true when user has all required roles', () => {
      expect(service.hasAllRoles(['admin', 'editor'], ['admin'])).toBe(true);
    });

    it('should return false when user is missing a role', () => {
      expect(service.hasAllRoles(['editor'], ['admin', 'editor'])).toBe(false);
    });
  });

  describe('caching', () => {
    beforeEach(() => createService(5000));

    it('should cache roles within TTL', async () => {
      const spy = vi.spyOn(repository, 'getRolesForUser');

      await service.getRoles('user-1');
      await service.getRoles('user-1');

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('should cache permissions within TTL', async () => {
      const spy = vi.spyOn(repository, 'getPermissionsForRoles');

      await service.getPermissions('user-1');
      await service.getPermissions('user-1');

      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('should evict cache after TTL expires', async () => {
      vi.useFakeTimers();
      const spy = vi.spyOn(repository, 'getRolesForUser');

      await service.getRoles('user-1');
      vi.advanceTimersByTime(6000);
      await service.getRoles('user-1');

      expect(spy).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    it('should force fresh call after invalidateCache', async () => {
      const spy = vi.spyOn(repository, 'getRolesForUser');

      await service.getRoles('user-1');
      service.invalidateCache('user-1');
      await service.getRoles('user-1');

      expect(spy).toHaveBeenCalledTimes(2);
    });
  });

  describe('no caching when TTL=0', () => {
    it('should always call repository', async () => {
      const spy = vi.spyOn(repository, 'getRolesForUser');

      await service.getRoles('user-1');
      await service.getRoles('user-1');

      expect(spy).toHaveBeenCalledTimes(2);
    });
  });

  describe('extractUserId', () => {
    it('should default to request.user.sub', () => {
      const id = service.extractUserId({ user: { sub: 'abc' } });
      expect(id).toBe('abc');
    });

    it('should return undefined when no user', () => {
      const id = service.extractUserId({});
      expect(id).toBeUndefined();
    });

    it('should use custom extractor when provided', async () => {
      const module = await Test.createTestingModule({
        providers: [
          RbacService,
          { provide: RBAC_USER_REPOSITORY, useValue: repository },
          {
            provide: MODULE_OPTIONS_TOKEN,
            useValue: {
              userIdExtractor: (req: { userId?: string }) => req.userId,
            },
          },
          { provide: RBAC_EVENT_EMITTER, useValue: undefined },
        ],
      }).compile();

      const svc = module.get(RbacService);
      expect(svc.extractUserId({ userId: 'custom-id' })).toBe('custom-id');
    });
  });
});
