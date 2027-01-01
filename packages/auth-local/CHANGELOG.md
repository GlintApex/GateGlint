# @glintapex/auth-local

## 0.2.0

### Minor Changes

- Add `onEvent` to `createLocalAuth`. It reports who did what to which account or invitation, including creating the first administrator, accepting an invitation and setting a new password from a reset link, so that you can write an audit log. Events never contain passwords, codes, links or hashes. If the callback throws, the operation still succeeds and the failure is logged. See "Audit events" in the README.
- Fix missing types in `@glintapex/auth-local/fastify`. Importing it now also adds `req.principal` and `app.requireAuth`; you can remove `import type {} from '@glintapex/auth-server/fastify'`.

### Patch Changes

- Updated dependencies
  - @glintapex/contracts@0.14.1
  - @glintapex/auth-server@0.14.1

## 0.1.1

### Patch Changes

- @glintapex/auth-server@0.14.0
  - @glintapex/contracts@0.14.0

## 0.1.0

First version (server side): email and password sign-in, invitation and reset links, one-time setup code, account deactivation, administrator recovery from the command line, and account linking when switching to an external identity provider.
