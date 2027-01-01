# @glintapex/auth-server

## 0.14.1

### Patch Changes

- Documentation changes only: the Chinese README no longer points to test files that are not in the public repository. The code is the same as in 0.14.0.
- Updated dependencies
  - @glintapex/contracts@0.14.1

## 0.14.0

### Patch Changes

- @glintapex/contracts@0.14.0

## 0.13.0

This changelog starts with this version. Earlier versions were for internal use only.

### What is included

- Login, callback, logout, back-channel logout, sessions and Gate events for any standard OpenID Connect provider.
- Adapters for Fastify and NestJS, stores for Prisma, and a mock Gate for tests.
- ESM and CommonJS builds.

### Added

Three options for standard OIDC providers. All are off by default, and nothing changes if you do not set them.

- `authorizeLogin(claims)` decides who may sign in. It runs after the tokens are verified and before anything is written. Unless it returns `true`, the login fails with 403, and the person's existing organization access and sessions are removed.
- `issuerTrailingSlash: 'preserve'` keeps the trailing slash of the issuer for discovery and issuer checks. Your ports still receive the issuer without the slash, so existing users are not affected.
- `userInfoFallback: true` reads the userinfo endpoint when the ID token has no `email`, after checking that `sub` matches.

### Changed

- Added an English README and `NOTICE`; the full Chinese reference moved to `README.zh-CN.md`.
