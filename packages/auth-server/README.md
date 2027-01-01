# @glintapex/auth-server

[简体中文（完整参考）](./README.zh-CN.md)

Server-side sign-in for Node.js apps that use [GateGlint](https://github.com/GlintApex/GateGlint), or any standard OpenID Connect provider. It handles login, callback, logout, back-channel logout, sessions and Gate events. Your app supplies storage.

- Sessions live in an httpOnly cookie. Only a hash of the session token is stored.
- Users are keyed by `(issuer, sub)`, never by email.
- Adapters for Fastify 5 and NestJS 10 to 12 (Express platform), and stores for Prisma 5 and 6.
- ESM and CommonJS builds.

## Install

```bash
npm install @glintapex/auth-server
```

Requires Node.js 20.19 or later.

## 1. Register the app in Gate

`<baseUrl>` is the public address of your API, including any path prefix. `<web>` is the public address of your web app.

```bash
gate app register --client-id <id> --name <name> --home-url <web>/ \
  --redirect-uri <baseUrl>/auth/callback \
  --backchannel-logout-uri <baseUrl>/auth/backchannel-logout \
  --events-url <baseUrl>/auth/events \
  --post-logout-uri <web>/
```

The command prints `GLINT_CLIENT_SECRET` and `GLINT_EVENTS_SECRET` once. Store them right away. Then enable the app for an organization (`gate org enable-app`) and grant users access (`gate access grant`).

## 2. Add the tables

Copy the `AppSession` and `GlintOrgAccess` models from `@glintapex/auth-server/prisma/glint-auth.prisma` into your `schema.prisma`. Also add:

- `User`: `issuer`, `sub` (`@@unique([issuer, sub])`) and `disabledAt`.
- `Org`: `issuer` and `gateOrgId` (`@@unique([issuer, gateOrgId])`).

Two columns are optional. Turn each one on only after you have migrated it:

| Column | Option | Effect |
| --- | --- | --- |
| `AppSession.idToken` | `prismaSessionStore(prisma.appSession, { idToken: true })` | Logout skips Gate's confirmation page |
| `GlintOrgAccess.role` | `prismaAccessStore(prisma.glintOrgAccess, { roles: true })` | `/auth/me` includes the organization role |

## 3. Create the auth object

```ts
import { createGlintAuth } from '@glintapex/auth-server';
import { prismaAccessStore, prismaSessionStore } from '@glintapex/auth-server/prisma';

export const auth = createGlintAuth({
  issuer: process.env.GLINT_ISSUER!,
  clientId: process.env.GLINT_CLIENT_ID!,
  clientSecret: process.env.GLINT_CLIENT_SECRET!,
  eventsSecret: process.env.GLINT_EVENTS_SECRET,
  baseUrl: process.env.PUBLIC_API_BASE!, // Same site as the web app, including any path prefix.
  postLogoutRedirectUri: `${process.env.PUBLIC_WEB_BASE}/`,
  ports: {
    users: myUserSync,      // You implement UserSync: upsert and look up users and organizations.
    pats: myPatResolver,    // You implement PatResolver: look up personal access tokens.
    sessions: prismaSessionStore(prisma.appSession),
    access: prismaAccessStore(prisma.glintOrgAccess),
  },
});
```

## 4. Connect your framework

**Fastify**

```ts
import { glintAuthFastify } from '@glintapex/auth-server/fastify';

await app.register(glintAuthFastify, { auth });
app.get('/projects', { preHandler: app.requireAuth }, async (req) => listProjects(req.principal!.orgIds));
```

**NestJS**

```ts
import { GlintAuthModule } from '@glintapex/auth-server/nest';

@Module({ imports: [GlintAuthModule.forRoot(auth)] })
export class AppModule {}

// Raw bodies are required to check event signatures.
const app = await NestFactory.create(AppModule, { rawBody: true });
```

Protect routes with `@UseGuards(GlintAuthGuard)` and read the user with `@CurrentPrincipal()`. If you use a global guard, let `/auth/*` through.

## Rules your app must follow

- Refuse access to any resource whose organization is not in `principal.orgIds`.
- `UserSync.upsertUser` must clear the local disabled flag. Login depends on it.
- Event handlers must be idempotent. Gate may deliver an event more than once.
- Serve `/auth/*` from the same site as the web app.
- Sessions last 12 hours. Call `auth.purgeExpiredSessions()` on a schedule, for example hourly.

Unauthenticated requests get `401 { "error": "unauthenticated" }`. If the session store is unavailable the answer is `503 { "error": "temporarily_unavailable" }`; the web app should not redirect to login in that case.

## Options worth knowing

| Option | Use it when |
| --- | --- |
| `gateApiBase` | Your server reaches Gate's management API over a private address. OIDC always uses `issuer` |
| `allowNoOrg` | Users without any organization may sign in |
| `defaultOrg` | Your provider does not send `glint_orgs`; every user joins this organization |
| `authorizeLogin` | You want to decide who may sign in, for example by email domain or group |
| `issuerTrailingSlash: 'preserve'` | Your provider's issuer ends with `/` |
| `userInfoFallback: true` | Your provider leaves `email` out of the ID token |

The last three are for standard OIDC providers and are off by default. Gate does not need them.

```ts
createGlintAuth({
  // ...
  issuerTrailingSlash: 'preserve',
  userInfoFallback: true,
  authorizeLogin: (claims) => claims.email_verified === true && claims.email.endsWith('@example.com'),
});
```

- **`authorizeLogin(claims)`** runs after the tokens are verified and before anything is written. Only `true` lets the person in; anything else returns 403. If that person has signed in before, their organization access is cleared and all their sessions are deleted. Personal access tokens stop working too, unless you set `allowNoOrg`; in that case revoke them yourself. If you cannot decide right now, for example because a lookup failed, throw an error: the answer is 503 and nothing changes.
- **`issuerTrailingSlash: 'preserve'`** uses your `issuer` exactly as written for discovery and issuer checks, so do not strip the slash yourself. Your ports still receive the issuer without the slash, so existing users keep their identity.
- **`userInfoFallback`** calls the userinfo endpoint only when the ID token has no `email`, and refuses the login if `sub` differs. ID token claims win over userinfo claims with the same name. `email` and `email_verified` are always taken together from userinfo.

**Path prefix such as `/api`:** include it in `baseUrl`. For Fastify, also pass `prefix: '/api'` to the plugin. For NestJS, `setGlobalPrefix('api')` is enough.

## Testing

`@glintapex/auth-server/testing` has a mock Gate (`createMockGate`), in-memory stores (`createMemoryPorts`), a small cookie-aware `Browser` and `loginAs`. Install `oidc-provider` as a dev dependency to use it.

## Security updates in the CommonJS build

The CommonJS files bundle `jose`, `openid-client` and `oauth4webapi` at fixed versions because those libraries only ship ESM. A security fix in one of them reaches CommonJS users through a new release of this package. Their licenses are in `dist/THIRD_PARTY_LICENSES.md`.

## License

Apache-2.0. Product names and logos are not covered by the license; see `NOTICE`.
