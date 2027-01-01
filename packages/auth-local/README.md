# @glintapex/auth-local

Built-in email and password accounts for Glint products that run without an external identity provider. Server side only; the sign-in, setup, invitation, reset and account management pages are in [`@glintapex/ui`](https://www.npmjs.com/package/@glintapex/ui).

- Sign in, sign out, change password
- Invitation links and password reset links that an administrator creates and passes on. No mail server is needed
- A one-time setup code for the first administrator, and administrator recovery from the command line
- Deactivating an account ends its sessions at once and tells your app to revoke API tokens and nodes
- An optional callback that reports who changed what, for your audit log

Not included: open registration, more than one organization, sending mail, two-step verification.

Sessions, `req.principal`, `app.requireAuth` and `/auth/me` are the same as in [`@glintapex/auth-server`](https://github.com/GlintApex/GateGlint/tree/main/packages/auth-server#readme), so the rest of your app does not need to know how people signed in.

Requires Node.js 20.19 or later, PostgreSQL, and Fastify 5 for the bundled routes.

## Setup

### 1. Install

    pnpm add @glintapex/auth-local @glintapex/auth-server

### 2. Add the tables

Copy the models from `node_modules/@glintapex/auth-local/prisma/glint-auth-local.prisma` into your `schema.prisma`, next to `AppSession` and `GlintOrgAccess` from `@glintapex/auth-server`, and create a migration. Every table is new; no existing table changes.

- If your `User.id` is `@db.Uuid`, add `@db.Uuid` to `GlintLocalAccount.userId`.
- `GlintOrgAccess` needs its optional `role` column. It carries `admin` or `member`.
- `User.email` must not be unique. People are identified by `(issuer, sub)`; local accounts use the issuer `urn:glint:local`.

### 3. Choose the login mode

```ts
import { resolveLoginMode } from '@glintapex/auth-local';

const mode = resolveLoginMode({
  mode: process.env.MYAPP_LOGIN_MODE, // local | oidc | gate
  issuer: process.env.GLINT_ISSUER,
  clientId: process.env.GLINT_CLIENT_ID,
  clientSecret: process.env.GLINT_CLIENT_SECRET,
});
```

The mode comes from configuration only and is read once at startup. An unknown value or missing settings throw, so the app refuses to start. If no mode is set but all three provider settings are present, the mode is `gate`, which keeps existing deployments working. When the identity provider is unreachable, sign-in fails; it never falls back to local accounts.

### 4. Provide the ports

Write one function that binds every port to a database client, so that the same code works inside a transaction:

```ts
import type { Prisma } from '@prisma/client';
import { createLocalAuth, type LocalAuthPorts } from '@glintapex/auth-local';
import { prismaLocalAuthStore } from '@glintapex/auth-local/prisma';
import { prismaAccessStore, prismaSessionStore } from '@glintapex/auth-server/prisma';

const bind = (db: Prisma.TransactionClient): LocalAuthPorts => ({
  users: new MyUserSync(db), // your existing UserSync
  sessions: prismaSessionStore(db.appSession),
  access: prismaAccessStore(db.glintOrgAccess, { roles: true }),
  local: prismaLocalAuthStore(db),
  async onDeprovisioned(userId, reason) {
    await revokeApiTokens(db, userId);
    if (reason === 'disabled') await revokeNodes(db, userId);
  },
});

export const createAuth = () => createLocalAuth({
  mode,
  baseUrl: 'https://app.example.com/api',
  webBaseUrl: 'https://app.example.com',
  org: { slug: 'acme', name: 'Acme' },
  ports: bind(prisma),
  transaction: (fn) => prisma.$transaction((tx) => fn(bind(tx))),
});
```

`onDeprovisioned` is required. It runs in the same transaction as the change; if it throws, the whole operation is rolled back.

| `reason` | When | What to revoke |
|---|---|---|
| `disabled` | An administrator deactivated the account | API tokens and nodes |
| `credentials_changed` | The password was changed or reset | API tokens, as with Gate's `user.credentials_changed` event |

### 5. Register the routes

```ts
import { glintLoginFastify } from '@glintapex/auth-local/fastify';

const app = Fastify({ trustProxy: '192.0.2.10' }); // address of your reverse proxy
await app.register(glintLoginFastify, {
  mode,
  local: createAuth,                       // called only in local mode
  external: () => createGlintAuth({ ... }), // called only in gate and oidc mode
  prefix: '/api',
});
```

The import also adds the types of `req.principal` and `app.requireAuth`.

Only one set of routes is registered. In `gate` and `oidc` mode no local route exists.

**Set `trustProxy` correctly.** Rate limits use `req.ip`. If it is wrong, either everyone shares one limit or clients can choose their own address.

### 6. Add the commands

```ts
import { createAccountLinker, runLocalAuthCli } from '@glintapex/auth-local';

process.exitCode = await runLocalAuthCli(process.argv.slice(2), {
  auth: mode === 'local' ? createAuth() : undefined,
  linker: createAccountLinker({ transaction }),
  print: (line) => process.stdout.write(`${line}\n`), // a terminal, not a logger
});
```

| Command | Purpose |
|---|---|
| `setup-code` | Prints the one-time link for creating the first administrator |
| `reset-admin <email>` | Prints a password reset link for an administrator who is locked out |
| `link-org <issuer> <org-id>`, `link-account <email> <issuer> <sub>` | Used when [switching to an identity provider](#switching-to-gate-or-another-identity-provider) |

These commands do not check who runs them. Never expose them, or `issueSetupCode`, `issueAdminResetLink` and the linker, over HTTP.

### 7. Clean up expired data

Call `auth.purgeExpired()` about once an hour. It replaces `purgeExpiredSessions()` from `@glintapex/auth-server`.

## Routes

All paths start with your prefix, for example `/api`. Bodies and responses are JSON. Routes that sign someone in set the session cookie and return `{ "ok": true }`.

| Route | Body | Notes |
|---|---|---|
| `GET /auth/login?returnTo=` | | Redirects to your sign-in page |
| `GET /auth/me`, `POST /auth/logout` | | Same as `@glintapex/auth-server` |
| `GET /auth/local/status` | | `{ setupRequired }` |
| `POST /auth/local/setup` | `code, email, name, password` | Creates the first administrator and signs in |
| `POST /auth/local/login` | `email, password` | |
| `POST /auth/local/password` | `currentPassword, newPassword` | Signs out everywhere else |
| `POST /auth/local/reset` | `code, password` | Does not sign in |
| `POST /auth/local/invites/inspect` | `code` | `{ email, orgName, expiresAt }` |
| `POST /auth/local/invites/accept` | `code, name, password` | Creates the account and signs in |

Administrators only, with a browser session (API tokens are refused):

| Route | Body | Notes |
|---|---|---|
| `GET /auth/local/accounts` | | |
| `POST /auth/local/accounts/:id/disable`, `/enable` | | |
| `POST /auth/local/accounts/:id/role` | `role` | `admin` or `member` |
| `POST /auth/local/accounts/:id/reset-link` | | Returns `code` and `url` once |
| `GET /auth/local/invites` | | Pending invitations, without codes |
| `POST /auth/local/invites` | `email, role` | Returns `code` and `url` once |
| `POST /auth/local/invites/:id/revoke` | | |

Links look like `https://app.example.com/invite#code=…`. Browsers do not send the part after `#`, so codes stay out of access logs. Your page reads the code and sends it in the request body. Change the page paths with `pages`, and lifetimes with `codeTtlMs`.

| Error | Status | Meaning |
|---|---|---|
| `invalid_request` | 400 | `field` names the problem |
| `weak_password` | 400 | `reason` is `password_too_short` (under 10) or `password_too_long` (over 256) |
| `invalid_current_password` | 400 | |
| `unauthenticated`, `invalid_credentials` | 401 | `invalid_credentials` does not say whether the account exists |
| `admin_required`, `session_required`, `csrf_rejected` | 403 | |
| `email_taken`, `last_admin`, `account_disabled`, `conflict` | 409 | |
| `code_invalid` | 410 | Unknown, used, revoked or expired |
| `too_many_attempts` | 429 | `retryAfterSec`, also in the `retry-after` header |

## Security behavior

- **Passwords** are stored as argon2id hashes.
- **Codes** are random 256-bit values. Only a SHA-256 hash is stored. Each works once; when it is submitted several times at once, one request succeeds. Invitations last 7 days; reset links and setup codes last 24 hours.
- **Rate limits** count failures per address and account, per address, and per account. The first two block for up to 15 minutes. The per-account limit starts after 50 failures in an hour, blocks for at most 60 seconds, and does not apply to networks the owner has signed in from in the last 90 days, so other people cannot keep the owner locked out.
- **Sessions** get a new token on every sign-in. Changing or resetting a password and deactivating an account end all earlier sessions, including any sign-in in progress.
- **Administrators:** the last active administrator cannot be deactivated or demoted. Invitations and reset links created by an administrator stop working when that person is deactivated or demoted.
- **Write requests** from another origin are rejected.
- **Logs** contain error names only. If you log request bodies yourself, exclude `/auth/local/`.

## Audit events

Pass `onEvent` to `createLocalAuth` to record who did what:

```ts
createLocalAuth({
  // ...
  async onEvent(event) {
    await writeAudit({
      orgId: event.orgId,
      actorId: event.actorUserId,
      action: event.type,
      targetId: 'userId' in event ? event.userId : 'inviteId' in event ? event.inviteId : event.setupLinkId,
      meta: 'role' in event ? { role: event.role } : undefined,
    });
  },
});
```

Every event has `type`, `at`, `actorUserId` and `orgId`. The user and organization IDs are the ones in your own tables. `orgId` is `null` until the first administrator exists.

| `type` | Other fields | `actorUserId` |
|---|---|---|
| `setup_link.created` | `setupLinkId` | `null` (command line) |
| `account.created` | `userId, accountId, role, inviteId` | The new user. `inviteId` is `null` for the first administrator |
| `account.disabled`, `account.enabled` | `userId, accountId` | The administrator |
| `account.role_changed` | `userId, accountId, role, previousRole` | The administrator |
| `invite.created` | `inviteId, email, role` | The administrator |
| `invite.revoked` | `inviteId` | The administrator |
| `reset_link.created` | `userId, accountId, resetLinkId` | The administrator, or `null` (command line) |
| `password.changed` | `userId, accountId` | The user |
| `password.reset` | `userId, accountId, resetLinkId` | The user. Whoever holds the link can do this; match `resetLinkId` with `reset_link.created` to see who created it |

- Events never contain passwords, codes, links or hashes. `invite.created` contains the invited email address.
- The callback runs after the change is committed and before the response is sent. Requests that are rejected, rolled back or change nothing produce no event.
- If the callback throws, the change still succeeds. The event type, the actor and target IDs, and the error name and code are written to `console.error`. The event is not sent again, so it can also be lost if the process stops right after the commit.
- The response waits for the callback. Set a timeout on any network call you make in it.
- Sign-ins, sign-outs, failed attempts and the `link-*` commands are not reported.

## Switching to Gate or another identity provider

People are linked one by one by an administrator. Accounts are never matched by email, because someone else could register the same address at the provider.

1. Implement the `relinkUser` and `relinkOrg` ports. Each updates `issuer` and `sub` (or `gateOrgId`) on one row.
2. Deactivate the accounts you will not link. Their API tokens would otherwise keep working.
3. Stop the app and back up the database.
4. Run `link-org <issuer> <org-id>`. The organization ID is the one your provider sends in `glint_orgs`, or the `id` of your `defaultOrg`. Without this step the next sign-in creates a new, empty organization.
5. Run `link-account <email> <issuer> <sub>` for each person. The user ID in your app stays the same, so their data and roles stay too. The local account and its password are removed.
6. Delete the remaining local sessions: `DELETE FROM glint_app_sessions WHERE issuer = 'urn:glint:local';`
7. Set the new login mode and start the app.

Link people before they first sign in through the provider. If someone signs in first, the provider identity already belongs to a new user and linking fails with `identity_taken`.

Moving existing Gate or OIDC users to local accounts is not supported yet.

## Testing

`@glintapex/auth-local/testing` provides `createMemoryLocalAuth()`, an in-memory implementation of the ports and `transaction`.

## License

Apache-2.0. Product names and logos are not covered by the license; see `NOTICE`.
