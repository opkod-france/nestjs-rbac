import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PermissionsGuard } from '../src/guards/permissions.guard';
import { RbacService } from '../src/rbac.service';
import { MODULE_OPTIONS_TOKEN } from '../src/rbac.module-definition';
import { RBAC_EVENT_EMITTER, RBAC_USER_REPOSITORY } from '../src/constants';
import { MockRbacRepository } from './fixtures/mock-rbac-repository';
import { REQUIRE_PERMISSIONS_KEY } from '../src/constants';

function createMockContext(
  request: unknown,
  handler = 'findAll',
  className = 'TestController',
): ExecutionContext {
  const handlerFn = () => {};
  Object.defineProperty(handlerFn, 'name', { value: handler });
  const classFn = class {};
  Object.defineProperty(classFn, 'name', { value: className });

  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handlerFn,
    getClass: () => classFn,
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let reflector: Reflector;
  let repository: MockRbacRepository;
  let eventEmitter: { emit: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    repository = new MockRbacRepository();
    repository.seedUserRoles('user-1', ['admin']);
    repository.seedRolePermissions('admin', ['article:read', 'article:write']);
    eventEmitter = { emit: vi.fn() };

    const module = await Test.createTestingModule({
      providers: [
        PermissionsGuard,
        Reflector,
        RbacService,
        { provide: RBAC_USER_REPOSITORY, useValue: repository },
        { provide: MODULE_OPTIONS_TOKEN, useValue: {} },
        { provide: RBAC_EVENT_EMITTER, useValue: eventEmitter },
      ],
    }).compile();

    guard = module.get(PermissionsGuard);
    reflector = module.get(Reflector);
  });

  it('should passthrough when no metadata is set', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const context = createMockContext({ user: { sub: 'user-1' } });

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('should allow when user has all required permissions', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      'article:read',
    ]);
    const context = createMockContext({ user: { sub: 'user-1' } });

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException when missing permissions', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      'article:delete',
    ]);
    const context = createMockContext({ user: { sub: 'user-1' } });

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('should throw ForbiddenException when no user', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      'article:read',
    ]);
    const context = createMockContext({});

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('should emit access denied event on permission failure', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      'article:delete',
    ]);
    const context = createMockContext({ user: { sub: 'user-1' } });

    await expect(guard.canActivate(context)).rejects.toThrow();

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'rbac.access_denied',
      expect.objectContaining({
        userId: 'user-1',
        reason: 'missing_permissions',
        required: ['article:delete'],
      }),
    );
  });

  it('should emit access denied event with no_user reason', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
      'article:read',
    ]);
    const context = createMockContext({});

    await expect(guard.canActivate(context)).rejects.toThrow();

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'rbac.access_denied',
      expect.objectContaining({
        userId: undefined,
        reason: 'no_user',
      }),
    );
  });

  it('should work with custom userIdExtractor', async () => {
    const module = await Test.createTestingModule({
      providers: [
        PermissionsGuard,
        Reflector,
        RbacService,
        { provide: RBAC_USER_REPOSITORY, useValue: repository },
        {
          provide: MODULE_OPTIONS_TOKEN,
          useValue: {
            userIdExtractor: (req: { auth?: { id?: string } }) =>
              req.auth?.id,
          },
        },
        { provide: RBAC_EVENT_EMITTER, useValue: undefined },
      ],
    }).compile();

    const customGuard = module.get(PermissionsGuard);
    const customReflector = module.get(Reflector);

    vi.spyOn(customReflector, 'getAllAndOverride').mockReturnValue([
      'article:read',
    ]);
    const context = createMockContext({ auth: { id: 'user-1' } });

    expect(await customGuard.canActivate(context)).toBe(true);
  });
});
