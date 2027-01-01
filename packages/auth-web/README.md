# @glintapex/auth-web

[简体中文](./README.zh-CN.md)

Headless React authentication for web apps whose API uses [`@glintapex/auth-server`](https://www.npmjs.com/package/@glintapex/auth-server). It has a provider, two hooks and a small API client, and no UI of its own.

The session is an httpOnly cookie. Nothing is stored in `localStorage` or `sessionStorage`.

## Install

```bash
npm install @glintapex/auth-web
```

Requires React 19. Building requires Node.js 22 or later.

## Provider and hooks

```tsx
import { GlintAuthProvider, useRequireAuth } from '@glintapex/auth-web';

export function Root() {
  return (
    <GlintAuthProvider>
      <Page />
    </GlintAuthProvider>
  );
}

function Page() {
  const { status, me } = useRequireAuth(); // Sends signed-out users to login.
  if (status === 'loading') return null;
  if (status === 'error') return <p>The service is unavailable. Please try again.</p>;
  return <p>{me?.user.email}</p>;
}
```

- `status` is `loading`, `authenticated`, `unauthenticated` or `error`.
- `useAuth()` reads the state and never redirects.
- `useRequireAuth()` redirects only when the user is signed out. Network errors and 5xx answers give `error` without a redirect, so an outage cannot cause a redirect loop.
- `reload()` fetches the current user again.

## API client

```ts
import { createApiClient } from '@glintapex/auth-web';

const api = createApiClient({ baseUrl: '/api' });
const projects = await api.get<Project[]>('/projects');
```

Requests include cookies and JSON is handled for you. A 401 redirects to login once, then throws `ApiError(401)`; pass `onUnauthorized` to change that. Other failures throw `ApiError(status, body)`. A 204 returns `undefined`.

## API behind a path prefix

If the API is served under `/api`, its auth routes are at `/api/auth/*`. Tell both the provider and the client:

```tsx
<GlintAuthProvider authBase="/api/auth">…</GlintAuthProvider>
```

```ts
const api = createApiClient({ baseUrl: '/api', authBase: '/api/auth' });
```

`loginUrl({ returnTo, authBase, screen: 'signup' })` builds a link to the login route; `screen: 'signup'` opens the sign-up page.

## Logging out

`logout()` ends the local session, then goes to the provider's logout page. If the request fails it throws `ApiError` and does not navigate, because the session is still valid. Ask the user to try again:

```ts
try {
  await logout();
} catch (e) {
  if (e instanceof ApiError) toast('Could not sign out. Please try again.');
}
```

## License

Apache-2.0. Product names and logos are not covered by the license; see `NOTICE`.
