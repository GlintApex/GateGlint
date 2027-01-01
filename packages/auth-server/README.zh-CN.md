# @glintapex/auth-server

[English](./README.md)

Glint App 接入 GateGlint（或任意标准 OIDC IdP）的服务端 SDK。要求 Node.js >= 20.19。

同时提供 ESM（`import`）与 CommonJS（`require`）产物：`.`、`./fastify`、`./nest`、`./prisma`、`./testing` 每个入口都有
`.js`/`.d.ts` 与 `.cjs`/`.d.cts`，按 `package.json` 的 `exports` 自动选择。`jose`、`openid-client` 只发布 ESM，
CommonJS 产物把它们（及其依赖 `oauth4webapi`，均为 MIT）以构建时的固定版本打包在内，许可证见 `dist/THIRD_PARTY_LICENSES.md`。

## 安装
    pnpm add @glintapex/auth-server

## 1. 在 Gate 注册 App
用 Gate 的 CLI 注册（`<baseUrl>` 为 App API 对外基址，含路径前缀，见第 6 节；`<web>` 为 App Web 的对外地址）：

    gate app register --client-id <id> --name <名称> --home-url <web>/ \
      --redirect-uri <baseUrl>/auth/callback \
      --backchannel-logout-uri <baseUrl>/auth/backchannel-logout \
      --events-url <baseUrl>/auth/events \
      --post-logout-uri <web>/

输出中的 `GLINT_CLIENT_SECRET` 与 `GLINT_EVENTS_SECRET` 只显示一次，请立即写入 App 的密钥文件。
之后在 Gate 中为 Org 启用该 App（`gate org enable-app`）并为用户开通（`gate access grant`）。

## 2. 数据库
把 `node_modules/@glintapex/auth-server/prisma/glint-auth.prisma` 中的 `AppSession`、`GlintOrgAccess` 合并进你的 `schema.prisma`；
`GlintOrgAccess.role` 为可选列：需要 `/auth/me` 返回组织角色时，把它迁移进数据库并使用 `prismaAccessStore(prisma.glintOrgAccess, { roles: true })`；不迁移则保持原用法，`/auth/me` 不带 `role`。
组织 logo：`UserSync.upsertOrg` 的输入多了可选 `logo`（Gate 下发的绝对地址），需要展示时在你的 `Org` 上增加可选列保存，并在 `getOrgs` 里返回；忽略它不影响功能。该字段三态：**缺失（`undefined`）表示本次未提供，保留旧值不改**；`null` 表示无/已清除，请据此清除旧值；字符串为当前 logo。
迁移 SQL 示例：`ALTER TABLE glint_org_access ADD COLUMN role TEXT NULL;`
`AppSession.idToken` 为可选列：迁移后使用 `prismaSessionStore(prisma.appSession, { idToken: true })`，SDK 在服务端会话里保存登录时的 ID Token（cookie 里只有随机 token），登出时作为 `id_token_hint` 连同 `post_logout_redirect_uri` 发给 Gate，Gate 直接登出、不再显示确认页；不迁移则保持原用法，登出时仍会看到 Gate 的确认页。迁移 SQL 示例：`ALTER TABLE glint_app_sessions ADD COLUMN "idToken" TEXT NULL;`；事件新增的开通不带 role（保留既有值），下次登录同步后更新。
在你的 `User` 上增加 `issuer`、`sub`（`@@unique([issuer, sub])`）与 `disabledAt`，在 `Org` 上增加 `issuer`、`gateOrgId`（`@@unique([issuer, gateOrgId])`）。

### Prisma 5 / 6
`prismaSessionStore`、`prismaAccessStore` 只依赖结构类型（不引入 `@prisma/client`），Prisma 5.22 与 6.x 生成的
`prisma.appSession`、`prisma.glintOrgAccess`（包括交互式事务里的 `tx.appSession` 等）都可直接传入，无需 `as` 断言。
每次发版前都会用 `glint-auth.prisma` 分别生成 Prisma 5 和 Prisma 6 的客户端，并做类型检查。

## 3. 端口
实现 `UserSync`（影子用户与本地 Org 的 upsert/查询）与 `PatResolver`（复用你现有的 PAT 表）；`SessionStore`/`AccessStore` 用内置 Prisma 实现：

```ts
import { createGlintAuth } from '@glintapex/auth-server';
import { prismaSessionStore, prismaAccessStore } from '@glintapex/auth-server/prisma';

export const auth = createGlintAuth({
  issuer: process.env.GLINT_ISSUER!,
  clientId: process.env.GLINT_CLIENT_ID!,
  clientSecret: process.env.GLINT_CLIENT_SECRET!,
  eventsSecret: process.env.GLINT_EVENTS_SECRET,
  baseUrl: process.env.PUBLIC_API_BASE!,        // 必须与 Web 同站；含路径前缀（如 https://app.example.com/api）
  postLogoutRedirectUri: process.env.PUBLIC_WEB_BASE + '/',
  ports: {
    users: myUserSync,
    pats: myPatResolver,
    sessions: prismaSessionStore(prisma.appSession),
    access: prismaAccessStore(prisma.glintOrgAccess),
  },
});
```

`baseUrl` 与 `issuer` 的末尾斜杠会被去掉；issuer 本身以 `/` 结尾的 IdP 见下文 `issuerTrailingSlash`。

`gateApiBase`（可选）：`auth.gate` 管理 API（成员列表、邀请、授予访问）的服务端调用基址，部署在同一内网时设为如 `http://gate-api:4100`，不经公网与 Cloudflare Access；缺省用 `issuer`。OIDC（discovery、授权、token、JWKS）始终走公网 `issuer`。自行实现 `SessionStore` 时，`deleteExpired(before)` 必须删除 `expiresAt < before` 的会话并返回数量。

### 允许无 Org 用户：`allowNoOrg`
默认情况下，`glint_orgs` 为空的用户登录得到 403，已登录用户的 Org 开通被全部撤销后会话也不再认证。
账户类应用（如 Gate 自己的控制台）需要让没有任何 Org 的用户也能进入：配置 `allowNoOrg: true` 后，
回调接受空 `glint_orgs`（本地开通同步为空列表），`principal.orgIds` 为空数组，`/auth/me` 返回 `orgs: []`；
已禁用用户仍被拒绝。默认值 `false`，行为与之前完全一致。

### 非 Gate 的 IdP：`defaultOrg`
IdP 的 ID Token 不含 `glint_orgs` 时（例如通用 OIDC IdP，`scope: 'openid email profile'`），可配置
`defaultOrg: { id, slug, name }`，所有登录用户都归入这个本地 Org；未配置时这类用户登录会得到 403。
`glint_orgs` 存在时 `defaultOrg` 不生效（`glint_orgs` 为空数组同样 403）。

### 标准 OIDC 的可选能力
三项都默认关闭，不配置时行为与以前完全一致；接 Gate 不需要。

```ts
createGlintAuth({
  // ...
  issuerTrailingSlash: 'preserve',
  userInfoFallback: true,
  authorizeLogin: (claims) => claims.email_verified === true && claims.email.endsWith('@example.com'),
});
```

- **`authorizeLogin(claims)`**：登录前钩子，在令牌校验之后、写入任何数据之前调用。只有严格返回 `true` 才放行，否则 403。
  被拒的人如果以前登录过，会被清空开通并删除全部会话（PAT 因没有开通而失效；`allowNoOrg: true` 的 App 需自行撤销 PAT）。
  所以只在"此人不应再进入"时返回 `false`；暂时无法判断（如查询外部名单失败）请抛错，SDK 返回 503 且不改动任何数据。
- **`issuerTrailingSlash: 'preserve'`**：discovery 与 `iss` 比对使用 `issuer` 的原值，用于 issuer 以 `/` 结尾的 IdP。
  传给端口的 `issuer`（用户、Org、会话）始终不带末尾斜杠，所以开关此项不会改变已有的 `(issuer, sub)`。App 自己也不要先把斜杠去掉。
- **`userInfoFallback: true`**：ID Token 没有 `email` 时查询 userinfo 端点，`sub` 不一致则拒绝登录。同名声明以 ID Token 为准，
  `email` 与 `email_verified` 成对取自 userinfo；群组等其余声明一并合并后再交给 `authorizeLogin`。ID Token 已有 `email` 时不查询。

## 4. 框架
- Fastify：`await app.register(glintAuthFastify, { auth })`；受保护路由用 `{ preHandler: app.requireAuth }`，读取 `req.principal`。
- Nest：`imports: [GlintAuthModule.forRoot(auth)]`，`@UseGuards(GlintAuthGuard)` + `@CurrentPrincipal()`；**必须** `NestFactory.create(AppModule, { rawBody: true })`。

未认证时返回 401 `{ error: 'unauthenticated' }`；会话/访问存储故障导致无法判断身份时，`requireAuth`、`GlintAuthGuard` 与 `/auth/me`
返回 503 `{ error: 'temporarily_unavailable' }`（前端不应因此跳转登录）。`/auth/me` 的响应一律带 `cache-control: no-store`。

### Nest 注意事项
- 只支持 `@nestjs/platform-express`（控制器直接使用 Express 的 req/res）。
- 若使用全局守卫（`APP_GUARD`），必须放行 `/auth/*` 路由（登录、回调、back-channel logout、事件 webhook 都是未登录请求）。
- `baseUrl` 是浏览器访问 `/auth/*` 时的对外基址，即 Web 的源（同站反向代理时再加路径前缀，见第 6 节），不是 Nest 监听的内网地址。

### NestJS（CommonJS）接入
Nest 10/11 的默认工程（`"module": "commonjs"`、`experimentalDecorators`、`emitDecoratorMetadata`）可直接使用：

```ts
// main.ts
const app = await NestFactory.create(AppModule, { rawBody: true }); // 必须：事件 webhook 按原始请求体验签
```

```ts
// app.module.ts
import { createGlintAuth } from '@glintapex/auth-server';
import { GlintAuthModule } from '@glintapex/auth-server/nest';
import { prismaSessionStore, prismaAccessStore } from '@glintapex/auth-server/prisma';

@Module({ imports: [GlintAuthModule.forRoot(createGlintAuth({ /* 同第 3 节 */ }))] })
export class AppModule {}
```

- `require('@glintapex/auth-server/nest')` 加载 `.cjs` 产物，控制器与守卫带装饰器元数据；`@nestjs/common`、`@nestjs/core` 用 App 自己安装的版本（peer 依赖）。
- 类型：`moduleResolution` 为 `node16`/`nodenext`/`bundler` 时按 `exports` 取 `.d.cts`；Nest 默认的 node10 解析（不读 `exports`）由 `typesVersions` 兜底。
- 只支持 `@nestjs/platform-express`；全局守卫须放行 `/auth/*`；`baseUrl` 即 Web 源（见上）。
- 测试同样可用 CommonJS：`require('@glintapex/auth-server/testing')` 的 `createMockGate()` 内部以动态 `import()` 加载只有 ESM 的 `oidc-provider`。
  testing 入口（模拟 Gate）建议在 Node 22 上运行：Node 20 下 `oidc-provider@9` 会打印 "Unsupported runtime" 警告。
- 同一进程里 `require` 与 `import` 会加载两份产物（`.cjs` 与 `.js`），类各不相同。注入令牌 `GLINT_AUTH` 取自全局 Symbol 注册表
  （`Symbol.for`），两份产物相同，因此 CJS 注册的 `GlintAuthModule` 也能被 ESM 入口的 `GLINT_AUTH`、`GlintAuthGuard` 使用（`tests/sdk-compat/cjs-nest` 有测试）。
  仍建议同一 App 只用一种入口，避免两份代码同时加载。
- 完整样例见仓库 `tests/sdk-compat/cjs-nest`（Nest 10 + CommonJS，login → callback → `/auth/me` → 守卫路由 → logout）。
- 未捕获异常的 500 响应体是 Nest 默认格式（`{ statusCode, message }`），与 Fastify 适配器的 `{ error: 'internal_error' }` 不同。

## 5. 授权（App 唯一需要改的地方）
资源所属 Org 不在 `principal.orgIds` 中时一律拒绝；App 自己的角色逻辑保持不变。
用户在本 App 的开通被全部撤销后（`orgIds` 为空），其会话与 PAT 都不再认证。

## 6. 部署在路径前缀下（如 `/api`）
cookie 会话要求 App Web 与 App API 同站；API 常由反向代理挂在 `/api` 下。此时：
- `baseUrl` 必须包含前缀，例如 `https://app.example.com/api`（redirect_uri 即 `https://app.example.com/api/auth/callback`）。
- Fastify：`fastify-plugin` 会忽略 `register` 的 `prefix`，须用插件选项：`app.register(glintAuthFastify, { auth, prefix: '/api' })`。
- Nest：`app.setGlobalPrefix('api')` 会同样作用于 `GlintAuthController`（路由变为 `/api/auth/*`）。
- Web 侧：`<GlintAuthProvider authBase="/api/auth">`，`createApiClient({ baseUrl: '/api', authBase: '/api/auth' })`。

## 7. 清理过期会话
会话固定 12 小时，过期会话只在被访问时惰性删除。App 必须定期清理：

```ts
setInterval(() => { auth.purgeExpiredSessions().catch((e) => console.error(e)); }, 60 * 60 * 1000).unref();
```

或在已有的 cron/定时任务中调用 `auth.purgeExpiredSessions()`（返回删除数量）。

## 8. 测试
`@glintapex/auth-server/testing` 提供 `createMockGate()`、`createMemoryPorts()`、`Browser`、`loginAs()`；需额外安装 `oidc-provider`（devDependency）。
`loginAs` 在同一浏览器上下文中已有模拟 Gate 会话时会沿用该用户（忽略 `login_hint`），切换用户请使用新的 browser context。

## Contracts & caveats
- `UserSync.upsertUser` **必须**清除本地的 disabled 标记（登录流程依赖这一点；`user.updated` 事件处理器会自行重新应用禁用）。
- `onDeprovisioned` 必须幂等：事件可能被重复投递。
- 未知类型的事件（Gate 比 SDK 新）在验签与 issuer 校验通过后返回 204 并记录告警，不会阻塞 Gate 的有序投递。
- PAT 的认证方案 `ApiKey` / `Bearer` 大小写不敏感；PAT 无法解析时回退到会话 cookie。
- `prismaAccessStore.replace` 不是事务性的（由 N 次 upsert 组成）。
- Nest 应用必须使用 `NestFactory.create(AppModule, { rawBody: true })`（事件签名校验需要原始请求体）。
- `/auth/*` 路由必须与 Web 应用同站提供（基于 cookie 的会话）。
- `auth.gate`（管理 API 客户端）每个请求默认 10 秒超时；网络错误/超时抛 `GateApiError(503, 'gate_unavailable')`，2xx 但响应无效抛 `GateApiError(502, 'invalid_response')`。
