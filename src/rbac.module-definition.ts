import { ConfigurableModuleBuilder } from '@nestjs/common';
import { RbacModuleOptions } from './interfaces/rbac-options.interface';

export const {
  ConfigurableModuleClass,
  MODULE_OPTIONS_TOKEN,
  OPTIONS_TYPE,
  ASYNC_OPTIONS_TYPE,
} = new ConfigurableModuleBuilder<RbacModuleOptions>()
  .setClassMethodName('forRoot')
  .build();
