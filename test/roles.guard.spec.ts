import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../src/guards/roles.guard';
import { RbacService } from '../src/rbac.service';
import { MODULE_OPTIONS_TOKEN } from '../src/rbac.module-definition';
import { RBAC_EVENT_EMITTER, RBAC_USER_REPOSITORY } from '../src/constants';
import { MockRbacRepository } from './fixtures/mock-rbac-repository';

function createMockContext(
  request: unknown,
  handler = 'delete',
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

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;
  let repository: MockRbacRepository;
  let eventEmitter: { emit: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    repository = new MockRbacRepository();
    repository.seedUserRoles('user-1', ['admin', 'editor']);
    eventEmitter = { emit: vi.fn() };

    const module = await Test.createTestingModule({
      providers: [
        RolesGuard,
        Reflector,
        RbacService,
        { provide: RBAC_USER_REPOSITORY, useValue: repository },
        { provide: MODULE_OPTIONS_TOKEN, useValue: {} },
        { provide: RBAC_EVENT_EMITTER, useValue: eventEmitter },
      ],
    }).compile();

    guard = module.get(RolesGuard);
    reflector = module.get(Reflector);
  });

  it('should passthrough when no metadata is set', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const context = createMockContext({ user: { sub: 'user-1' } });

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('should allow when user has all required roles', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['admin']);
    const context = createMockContext({ user: { sub: 'user-1' } });

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('should throw ForbiddenException when missing roles', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['superadmin']);
    const context = createMockContext({ user: { sub: 'user-1' } });

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('should throw ForbiddenException when no user', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['admin']);
    const context = createMockContext({});

    await expect(guard.canActivate(context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('should emit access denied event on role failure', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['superadmin']);
    const context = createMockContext({ user: { sub: 'user-1' } });

    await expect(guard.canActivate(context)).rejects.toThrow();

    expect(eventEmitter.emit).toHaveBeenCalledWith(
      'rbac.access_denied',
      expect.objectContaining({
        userId: 'user-1',
        reason: 'missing_roles',
        required: ['superadmin'],
      }),
    );
  });

  it('should emit access denied event with no_user reason', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['admin']);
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

  it('should only call getRolesForUser, not getPermissionsForRoles', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['admin']);
    const getRolesSpy = vi.spyOn(repository, 'getRolesForUser');
    const getPermsSpy = vi.spyOn(repository, 'getPermissionsForRoles');
    const context = createMockContext({ user: { sub: 'user-1' } });

    await guard.canActivate(context);

    expect(getRolesSpy).toHaveBeenCalledTimes(1);
    expect(getPermsSpy).not.toHaveBeenCalled();
  });
});
