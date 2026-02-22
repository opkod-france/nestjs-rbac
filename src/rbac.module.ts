import { Module, type DynamicModule, type Provider } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import {
  ConfigurableModuleClass,
  MODULE_OPTIONS_TOKEN,
  OPTIONS_TYPE,
  ASYNC_OPTIONS_TYPE,
} from './rbac.module-definition';
import { RbacService } from './rbac.service';
import { PermissionsGuard } from './guards/permissions.guard';
import { RolesGuard } from './guards/roles.guard';
import { RBAC_EVENT_EMITTER, RBAC_USER_REPOSITORY } from './constants';
const eventEmitterProvider: Provider = {
  provide: RBAC_EVENT_EMITTER,
  useFactory: (moduleRef: ModuleRef) => {
    try {
      return moduleRef.get('EventEmitter2', { strict: false });
    } catch {
      return undefined;
    }
  },
  inject: [ModuleRef],
};

@Module({})
export class RbacModule extends ConfigurableModuleClass {
  static forRoot(options: typeof OPTIONS_TYPE): DynamicModule {
    const { repository, ...moduleOptions } = options;
    const base = super.forRoot(moduleOptions);

    return {
      ...base,
      providers: [
        ...(base.providers ?? []),
        {
          provide: RBAC_USER_REPOSITORY,
          useValue: repository,
        },
        RbacService,
        PermissionsGuard,
        RolesGuard,
        eventEmitterProvider,
      ],
      exports: [
        ...(base.exports ?? []),
        RbacService,
        PermissionsGuard,
        RolesGuard,
        RBAC_USER_REPOSITORY,
        MODULE_OPTIONS_TOKEN,
      ],
    };
  }

  static forRootAsync(options: typeof ASYNC_OPTIONS_TYPE): DynamicModule {
    const base = super.forRootAsync(options);

    return {
      ...base,
      providers: [
        ...(base.providers ?? []),
        RbacService,
        PermissionsGuard,
        RolesGuard,
        eventEmitterProvider,
      ],
      exports: [
        ...(base.exports ?? []),
        RbacService,
        PermissionsGuard,
        RolesGuard,
        MODULE_OPTIONS_TOKEN,
      ],
    };
  }
}
