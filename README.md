# @opkod-france/nestjs-rbac

[![CI](https://github.com/opkod-france/nestjs-rbac/actions/workflows/ci.yml/badge.svg)](https://github.com/opkod-france/nestjs-rbac/actions/workflows/ci.yml)
[![Release](https://github.com/opkod-france/nestjs-rbac/actions/workflows/release.yml/badge.svg)](https://github.com/opkod-france/nestjs-rbac/actions/workflows/release.yml)
[![semantic-release: angular](https://img.shields.io/badge/semantic--release-angular-e10079?logo=semantic-release)](https://github.com/semantic-release/semantic-release)
[![NestJS](https://img.shields.io/badge/NestJS-10%20%7C%2011-E0234E?logo=nestjs&logoColor=white)](https://nestjs.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Role-Based Access Control module for NestJS. Users have **roles**, roles have **permissions**, guards check either. Includes an abstract repository for data, optional in-process caching, and optional event emission via `@nestjs/event-emitter`.

## Table of contents

- [Architecture](#architecture)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Global guards](#global-guards)
- [Caching](#caching)
- [Custom user ID extraction](#custom-user-id-extraction)
- [Events](#events)
- [Examples](#examples)
- [API reference](#api-reference)
- [License](#license)

## Architecture

```mermaid
graph LR
    Request["HTTP Request"] --> Guard

    subgraph RbacModule
        Guard["PermissionsGuard / RolesGuard"]
        Guard -->|extract userId| Service["RbacService"]
        Service -->|cache miss| Repo["RbacUserRepository"]
        Service -->|cache hit| Cache["In-process Map"]
        Guard -->|on denial| Events["EventEmitter2?"]
    end

    Repo --> DB[(Your Database)]
    Guard -->|pass| Handler["Route Handler"]
    Guard -->|deny| Forbidden["403 Forbidden"]
```

### Guard flow

```mermaid
flowchart TD
    A[Incoming request] --> B{Metadata present?}
    B -- No --> C[Return true — passthrough]
    B -- Yes --> D{User ID found?}
    D -- No --> E[Emit no_user event] --> F[Throw ForbiddenException]
    D -- Yes --> G[Fetch roles/permissions]
    G --> H{Has all required?}
    H -- Yes --> I[Return true]
    H -- No --> J[Emit missing_* event] --> F
```

### Why two repository methods?

```mermaid
sequenceDiagram
    participant G as RolesGuard
    participant S as RbacService
    participant R as Repository

    G->>S: getRoles(userId)
    S->>R: getRolesForUser(userId)
    R-->>S: ['admin', 'editor']
    S-->>G: ['admin', 'editor']
    Note right of G: Roles check done — no permissions query needed.

    participant PG as PermissionsGuard
    PG->>S: getPermissions(userId)
    S->>R: getRolesForUser(userId)
    R-->>S: ['admin', 'editor']
    S->>R: getPermissionsForRoles(['admin', 'editor'])
    R-->>S: ['article:read', 'article:write', 'article:delete']
    S-->>PG: ['article:read', 'article:write', 'article:delete']
```

Splitting `getRolesForUser` and `getPermissionsForRoles` means `RolesGuard` never pays for a permissions lookup.

## Installation

```bash
npm install @opkod-france/nestjs-rbac
```

### Peer dependencies

| Package | Required |
|---------|----------|
| `@nestjs/common` | `^10 \|\| ^11` |
| `@nestjs/core` | `^10 \|\| ^11` |
| `rxjs` | `^7` |
| `@nestjs/event-emitter` | Optional — enables `rbac.access_denied` events |
| `@opkod-france/nestjs-auth` | Optional — `request.user.sub` convention |

## Quick start

### 1. Implement the repository

```ts
import { RbacUserRepository } from '@opkod-france/nestjs-rbac';
import { Injectable } from '@nestjs/common';

@Injectable()
export class MyRbacRepository extends RbacUserRepository {
  constructor(private readonly db: DatabaseService) {
    super();
  }

  async getRolesForUser(userId: string): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT role FROM user_roles WHERE user_id = $1',
      [userId],
    );
    return rows.map((r) => r.role);
  }

  async getPermissionsForRoles(roles: string[]): Promise<string[]> {
    const rows = await this.db.query(
      'SELECT DISTINCT permission FROM role_permissions WHERE role = ANY($1)',
      [roles],
    );
    return rows.map((r) => r.permission);
  }
}
```

### 2. Register the module

```ts
import { RbacModule } from '@opkod-france/nestjs-rbac';

@Module({
  imports: [
    RbacModule.forRoot({
      repository: new MyRbacRepository(),
      cache: { ttl: 300_000 }, // optional — 5 min in-process cache
    }),
  ],
})
export class AppModule {}
```

### 3. Protect routes

```ts
import {
  RequirePermissions,
  RequireRoles,
  PermissionsGuard,
  RolesGuard,
} from '@opkod-france/nestjs-rbac';

@UseGuards(PermissionsGuard)
@Controller('articles')
export class ArticlesController {
  @RequirePermissions('article:read')
  @Get()
  findAll() {}

  @RequirePermissions('article:write')
  @Post()
  create() {}
}

@UseGuards(RolesGuard)
@Controller('admin')
export class AdminController {
  @RequireRoles('admin')
  @Delete(':id')
  delete() {}
}
```

## Configuration

### `RbacModuleOptions`

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `repository` | `RbacUserRepository` | — | Your repository implementation (required for `forRoot`) |
| `cache` | `{ ttl: number }` | `{ ttl: 0 }` | Cache TTL in milliseconds. `0` disables caching |
| `userIdExtractor` | `(request: unknown) => string \| undefined` | `req.user?.sub` | Custom user ID extraction from the request |

### Async configuration

```ts
@Module({
  providers: [
    { provide: RBAC_USER_REPOSITORY, useClass: MyRbacRepository },
  ],
  exports: [RBAC_USER_REPOSITORY],
})
class RbacRepoModule {}

@Module({
  imports: [
    RbacRepoModule,
    RbacModule.forRootAsync({
      imports: [RbacRepoModule],
      useFactory: (config: ConfigService) => ({
        cache: { ttl: config.get('RBAC_CACHE_TTL') },
      }),
      inject: [ConfigService],
    }),
  ],
})
export class AppModule {}
```

With `forRootAsync`, the consumer provides `RBAC_USER_REPOSITORY` via an imported module.

## Global guards

Register guards globally so every route is protected by default. Routes **without** `@RequirePermissions()` or `@RequireRoles()` pass through automatically.

```ts
import { APP_GUARD } from '@nestjs/core';
import { PermissionsGuard, RolesGuard } from '@opkod-france/nestjs-rbac';

@Module({
  providers: [
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
```

## Caching

The service uses an in-process `Map` with TTL-based eviction. No external dependencies required.

```ts
RbacModule.forRoot({
  repository: new MyRbacRepository(),
  cache: { ttl: 300_000 }, // 5 minutes
})
```

| TTL | Behavior |
|-----|----------|
| `0` (default) | No caching — every guard check hits the repository |
| `> 0` | Roles and permissions cached per user until TTL expires |

Programmatic invalidation:

```ts
@Injectable()
export class RolesAdminService {
  constructor(private readonly rbacService: RbacService) {}

  async updateUserRoles(userId: string, roles: string[]) {
    await this.db.setRoles(userId, roles);
    this.rbacService.invalidateCache(userId); // force fresh lookup on next request
  }
}
```

## Custom user ID extraction

By default guards read `request.user.sub`, which is compatible with `@opkod-france/nestjs-auth`. Override for any auth system:

```ts
RbacModule.forRoot({
  repository: new MyRbacRepository(),
  userIdExtractor: (req: any) => req.auth?.userId,
})
```

## Events

When `@nestjs/event-emitter` is installed, the guards emit `rbac.access_denied` events on denial:

```ts
import { OnEvent } from '@nestjs/event-emitter';
import { AccessDeniedEvent } from '@opkod-france/nestjs-rbac';

@Injectable()
export class SecurityLogger {
  @OnEvent('rbac.access_denied')
  handleAccessDenied(event: AccessDeniedEvent) {
    console.warn(
      `Access denied: user=${event.userId} reason=${event.reason} ` +
      `required=${event.required.join(',')} handler=${event.handler}`,
    );
  }
}
```

### `AccessDeniedEvent`

| Field | Type | Description |
|-------|------|-------------|
| `userId` | `string \| undefined` | The user who was denied (`undefined` if no user) |
| `reason` | `'missing_permissions' \| 'missing_roles' \| 'no_user'` | Why access was denied |
| `required` | `string[]` | The permissions or roles that were required |
| `handler` | `string` | Controller method that was guarded (e.g. `ArticlesController.delete`) |

## Examples

### Multi-tenant SaaS platform

A SaaS platform where each tenant has its own role hierarchy. The repository resolves roles and permissions scoped to the user's organization.

```mermaid
graph TD
    subgraph "Organization: Acme Corp"
        Owner["owner"]
        Owner --> Admin["admin"]
        Admin --> Manager["manager"]
        Manager --> Member["member"]
        Member --> Viewer["viewer"]
    end

    Owner -.->|inherits all| Viewer
```

```ts
// prisma-rbac.repository.ts
@Injectable()
export class PrismaRbacRepository extends RbacUserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async getRolesForUser(userId: string): Promise<string[]> {
    const memberships = await this.prisma.orgMembership.findMany({
      where: { userId },
      select: { role: true },
    });
    return memberships.map((m) => m.role);
  }

  async getPermissionsForRoles(roles: string[]): Promise<string[]> {
    const permissions = await this.prisma.rolePermission.findMany({
      where: { role: { in: roles } },
      select: { permission: true },
      distinct: ['permission'],
    });
    return permissions.map((p) => p.permission);
  }
}
```

```ts
// tenant.controller.ts
@UseGuards(JwtAuthGuard, PermissionsGuard, RolesGuard)
@Controller('org/:orgId')
export class TenantController {
  @RequirePermissions('org:read')
  @Get('dashboard')
  dashboard() {}

  @RequirePermissions('org:billing:read')
  @Get('billing')
  billing() {}

  @RequireRoles('owner')
  @Delete()
  deleteOrganization() {}

  @RequirePermissions('org:members:invite')
  @Post('members')
  inviteMember() {}

  @RequireRoles('admin')
  @Patch('members/:memberId/role')
  changeRole() {}
}
```

---

### CMS with content workflows

A content management system with granular permissions per content type — articles, pages, and media.

```mermaid
graph LR
    subgraph Roles
        Admin["admin"]
        Editor["editor"]
        Author["author"]
        Contributor["contributor"]
    end

    subgraph Permissions
        Admin --> AR["article:*"]
        Admin --> PR["page:*"]
        Admin --> MR["media:*"]
        Editor --> AE["article:read, write, publish"]
        Editor --> PE["page:read, write"]
        Author --> AA["article:read, write"]
        Contributor --> AC["article:read, draft"]
    end
```

```ts
// content.controller.ts
@UseGuards(PermissionsGuard)
@Controller('content')
export class ContentController {
  // Anyone with article:read can list
  @RequirePermissions('article:read')
  @Get('articles')
  listArticles() {}

  // Contributors can draft, but not publish
  @RequirePermissions('article:draft')
  @Post('articles/draft')
  createDraft(@CurrentUser('sub') userId: string, @Body() dto: CreateArticleDto) {}

  // Only editors+ can publish
  @RequirePermissions('article:publish')
  @Post('articles/:id/publish')
  publish(@Param('id') id: string) {}

  // Only admins can delete
  @RequirePermissions('article:delete')
  @Delete('articles/:id')
  deleteArticle(@Param('id') id: string) {}
}

@UseGuards(PermissionsGuard)
@Controller('media')
export class MediaController {
  @RequirePermissions('media:upload')
  @Post('upload')
  upload() {}

  @RequirePermissions('media:delete')
  @Delete(':id')
  remove(@Param('id') id: string) {}
}
```

---

### E-commerce with role-based admin panel

An e-commerce backend with separate permissions for catalog management, order processing, and customer support.

```ts
// Seed your role-permission mapping:
// warehouse_staff  → ['order:read', 'order:fulfill', 'inventory:read', 'inventory:write']
// support_agent    → ['order:read', 'customer:read', 'customer:write', 'refund:create']
// catalog_manager  → ['product:read', 'product:write', 'product:delete', 'category:write']
// admin            → all of the above

@UseGuards(PermissionsGuard)
@Controller('admin/orders')
export class OrderAdminController {
  @RequirePermissions('order:read')
  @Get()
  listOrders() {}

  @RequirePermissions('order:fulfill')
  @Post(':id/fulfill')
  fulfillOrder(@Param('id') id: string) {}

  @RequirePermissions('refund:create')
  @Post(':id/refund')
  refundOrder(@Param('id') id: string) {}
}

@UseGuards(PermissionsGuard)
@Controller('admin/products')
export class ProductAdminController {
  @RequirePermissions('product:read')
  @Get()
  listProducts() {}

  @RequirePermissions('product:write')
  @Post()
  createProduct(@Body() dto: CreateProductDto) {}

  @RequirePermissions('product:delete')
  @Delete(':id')
  deleteProduct(@Param('id') id: string) {}
}
```

---

### Access denied alerting

Monitor denied access attempts in real time and trigger alerts for suspicious patterns.

```mermaid
sequenceDiagram
    participant G as Guard
    participant E as EventEmitter2
    participant M as Monitor
    participant S as Slack/PagerDuty

    G->>E: emit('rbac.access_denied', event)
    E->>M: handleAccessDenied(event)
    M->>M: track per-user denials
    alt threshold exceeded
        M->>S: send alert
    end
```

```ts
@Injectable()
export class AccessDeniedMonitor {
  private readonly denials = new Map<string, { count: number; firstAt: Date }>();
  private readonly THRESHOLD = 10;
  private readonly WINDOW_MS = 60_000; // 1 minute

  constructor(private readonly alertService: AlertService) {}

  @OnEvent('rbac.access_denied')
  async handle(event: AccessDeniedEvent) {
    if (!event.userId) return;

    const entry = this.denials.get(event.userId) ?? {
      count: 0,
      firstAt: new Date(),
    };
    entry.count++;
    this.denials.set(event.userId, entry);

    // Reset window if expired
    if (Date.now() - entry.firstAt.getTime() > this.WINDOW_MS) {
      this.denials.set(event.userId, { count: 1, firstAt: new Date() });
      return;
    }

    if (entry.count >= this.THRESHOLD) {
      await this.alertService.send({
        severity: 'high',
        message: `User ${event.userId} denied ${entry.count} times in 1 minute`,
        context: {
          lastReason: event.reason,
          lastHandler: event.handler,
          lastRequired: event.required,
        },
      });
      this.denials.delete(event.userId);
    }
  }
}
```

## API reference

### Decorators

| Decorator | Description |
|-----------|-------------|
| `@RequirePermissions(...perms)` | Requires the user to have **all** listed permissions |
| `@RequireRoles(...roles)` | Requires the user to have **all** listed roles |

### Guards

| Guard | Reads metadata from | Calls |
|-------|---------------------|-------|
| `PermissionsGuard` | `@RequirePermissions()` | `getRoles` + `getPermissionsForRoles` |
| `RolesGuard` | `@RequireRoles()` | `getRoles` only |

### `RbacService`

| Method | Description |
|--------|-------------|
| `getRoles(userId)` | Returns user roles (cached if TTL > 0) |
| `getPermissions(userId)` | Returns user permissions (fetches roles first) |
| `hasAllPermissions(userPerms, required)` | `every()` check |
| `hasAllRoles(userRoles, required)` | `every()` check |
| `invalidateCache(userId)` | Evicts cached entry for a user |
| `extractUserId(request)` | Extracts user ID using configured strategy |

### Constants

| Token | Description |
|-------|-------------|
| `RBAC_USER_REPOSITORY` | DI token for the repository |
| `RBAC_EVENT_EMITTER` | DI token for the optional EventEmitter2 |
| `REQUIRE_PERMISSIONS_KEY` | Metadata key set by `@RequirePermissions()` |
| `REQUIRE_ROLES_KEY` | Metadata key set by `@RequireRoles()` |

## License

MIT
