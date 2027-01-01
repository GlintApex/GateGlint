# GateGlint packages

[![CI](https://github.com/GlintApex/GateGlint/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/GlintApex/GateGlint/actions/workflows/ci.yml)

Sign-in, user interface and documentation packages from GateGlint, for apps built with Node.js and React.

GateGlint is a self-hosted OpenID Connect identity provider. **The Gate server itself is not public yet.** This repository has only the six npm packages below. You can use them without Gate: `@glintapex/auth-server` works with any standard OpenID Connect provider, and `@glintapex/auth-local` needs no provider at all.

| Package | What it does |
| --- | --- |
| [`@glintapex/auth-server`](./packages/auth-server) | Server-side sign-in, sessions and sign-out for Fastify and NestJS, with any standard OpenID Connect provider |
| [`@glintapex/auth-local`](./packages/auth-local) | Built-in email and password accounts for apps that run without an identity provider |
| [`@glintapex/auth-web`](./packages/auth-web) | React hooks and an API client for apps that use `auth-server` or `auth-local` |
| [`@glintapex/ui`](./packages/ui) | React components for consoles built with Next.js and Ant Design |
| [`@glintapex/help-cli`](./packages/help-cli) | Command that builds and checks an in-app user manual written in Markdown |
| [`@glintapex/contracts`](./packages/contracts) | Types, schemas and small helpers shared by the other packages |

## Try it

This example signs a user in against the mock provider that ships with `@glintapex/auth-server`. It needs Node.js 22, and no database or provider.

```bash
npm init -y
npm install @glintapex/auth-server fastify fastify-plugin oidc-provider
```

Save this as `app.mjs`:

```js
import Fastify from 'fastify';
import { createGlintAuth } from '@glintapex/auth-server';
import { glintAuthFastify } from '@glintapex/auth-server/fastify';
import { Browser, createMemoryPorts, createMockGate } from '@glintapex/auth-server/testing';

const baseUrl = 'http://127.0.0.1:3000';

// A mock provider with one user. Use your real provider in production.
const gate = await createMockGate();
gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`] });
gate.addUser({ email: 'ann@example.com', orgs: [{ id: '0192f3a4-5b6c-7d8e-9f01-000000000001', slug: 'acme', name: 'Acme' }] });

const auth = createGlintAuth({
  issuer: gate.issuer,
  clientId: 'demo',
  clientSecret: 'demo-secret',
  baseUrl,
  allowInsecureIssuer: true, // Only for this local example.
  ports: createMemoryPorts().ports, // Use your database in production.
});

const app = Fastify();
await app.register(glintAuthFastify, { auth });
app.get('/projects', { preHandler: app.requireAuth }, async (req) => ({ user: req.principal.email }));
await app.listen({ host: '127.0.0.1', port: 3000 });

// Sign in the way a browser would.
const browser = new Browser();
console.log('Before sign-in:', (await browser.get(`${baseUrl}/projects`)).status);
await browser.follow(`${baseUrl}/auth/login?login_hint=ann@example.com`);
const res = await browser.get(`${baseUrl}/projects`);
console.log('After sign-in:', res.status, await res.json());

await app.close();
await gate.close();
```

Run `node app.mjs`. It prints:

```text
Before sign-in: 401
After sign-in: 200 { user: 'ann@example.com' }
```

To connect a real app, continue with the README of [`auth-server`](./packages/auth-server) or [`auth-local`](./packages/auth-local).

## Build locally

You need Node.js 22 or 24 and pnpm 10. The tests of `@glintapex/ui` do not pass on Node.js 25 and later yet, because its built-in `localStorage` conflicts with the test environment. All dependencies come from the public npm registry.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm test
```

Run `pnpm build` before the other two commands, because the packages use each other's build output. [CI](./.github/workflows/ci.yml) runs the same four commands on Node.js 22 and 24 for every pull request.

Code comments and some test names are in Chinese. Every package has an English README.

## Releases

Each package has a `CHANGELOG.md`. Packages on npm do not have a provenance statement yet: npm creates one only when a package is published from a supported CI service, and the first versions are published from a maintainer's computer.

## Contributing and security

See [CONTRIBUTING.md](./CONTRIBUTING.md) before you open a pull request. Report security problems privately as described in [SECURITY.md](./SECURITY.md).

## License

[Apache-2.0](./LICENSE). Product names and logos are not covered by the license; see [NOTICE](./NOTICE).
