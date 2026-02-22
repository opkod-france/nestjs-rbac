import { Test } from '@nestjs/testing';
import { RbacModule } from '../src/rbac.module';
import { RbacService } from '../src/rbac.service';
import { PermissionsGuard } from '../src/guards/permissions.guard';
import { RolesGuard } from '../src/guards/roles.guard';
import { MockRbacRepository } from './fixtures/mock-rbac-repository';
import { RBAC_USER_REPOSITORY } from '../src/constants';
import { Module } from '@nestjs/common';

describe('RbacModule', () => {
  describe('forRoot', () => {
    it('should resolve RbacService and both guards', async () => {
      const repository = new MockRbacRepository();

      const module = await Test.createTestingModule({
        imports: [
          RbacModule.forRoot({
            repository,
            cache: { ttl: 0 },
          }),
        ],
      }).compile();

      expect(module.get(RbacService)).toBeInstanceOf(RbacService);
      expect(module.get(PermissionsGuard)).toBeInstanceOf(PermissionsGuard);
      expect(module.get(RolesGuard)).toBeInstanceOf(RolesGuard);
    });
  });

  describe('forRootAsync', () => {
    it('should resolve with factory', async () => {
      const repository = new MockRbacRepository();

      @Module({
        providers: [
          { provide: RBAC_USER_REPOSITORY, useValue: repository },
        ],
        exports: [RBAC_USER_REPOSITORY],
      })
      class RepoModule {}

      const module = await Test.createTestingModule({
        imports: [
          RepoModule,
          RbacModule.forRootAsync({
            imports: [RepoModule],
            useFactory: () => ({ cache: { ttl: 0 } }),
          }),
        ],
      }).compile();

      expect(module.get(RbacService)).toBeInstanceOf(RbacService);
      expect(module.get(PermissionsGuard)).toBeInstanceOf(PermissionsGuard);
      expect(module.get(RolesGuard)).toBeInstanceOf(RolesGuard);
    });
  });

  describe('consumer module', () => {
    it('should make guards injectable in consumer modules', async () => {
      const repository = new MockRbacRepository();

      @Module({
        imports: [RbacModule.forRoot({ repository })],
      })
      class ConsumerModule {}

      const module = await Test.createTestingModule({
        imports: [ConsumerModule],
      }).compile();

      expect(module.get(RbacService)).toBeInstanceOf(RbacService);
      expect(module.get(PermissionsGuard)).toBeInstanceOf(PermissionsGuard);
      expect(module.get(RolesGuard)).toBeInstanceOf(RolesGuard);
    });
  });
});
