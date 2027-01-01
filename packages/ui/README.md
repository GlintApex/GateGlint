# @glintapex/ui

[简体中文（完整参考）](./README.zh-CN.md)

React components for building consoles on Next.js and Ant Design 6: theme and design tokens, an application shell with sidebar, top bar and command palette, page layouts, tables, members, notifications, uploads, rich text, and an in-app help center. It works with [`@glintapex/auth-web`](https://www.npmjs.com/package/@glintapex/auth-web) for sign-in.

This page covers setup and the main ideas. The Chinese reference describes every component, and [DESIGN.md](./DESIGN.md) (Chinese) has the design rules.

## Install

```bash
npm install @glintapex/ui @glintapex/auth-web antd @ant-design/nextjs-registry lucide-react next next-intl react react-dom
```

Requires React 19, Next.js 15, Ant Design 6 and Node.js 22 or later. `@glintapex/auth-web` is a peer dependency because the app and this package must share one copy.

## Entry points

| Import | Contents |
| --- | --- |
| `@glintapex/ui` | Client components |
| `@glintapex/ui/next` | Tokens, i18n helpers and metadata. Safe in server and client code |
| `@glintapex/ui/next/icons` | `glintIconRoutes`, `glintManifest`. Server route handlers only |
| `@glintapex/ui/next/csp` | Content Security Policy and security headers |
| `@glintapex/ui/routes` | Route table functions. Safe in server and client code |
| `@glintapex/ui/brand` | `ProductIconData` type and built-in icon data. No dependencies |
| `@glintapex/ui/help` | Help center and release notes |
| `@glintapex/ui/rich-text` | Rich text editor and viewer, loaded separately |

In server components, import constants such as `APP_ACCENTS` from `@glintapex/ui/next`. The main entry is a client module, so values imported from it on the server are only references.

## Set up

**1. Languages**

```ts
// src/i18n/routing.ts
import { createGlintRouting } from '@glintapex/ui/next';
export const routing = createGlintRouting({ locales: ['en', 'zh'], defaultLocale: 'en' });

// src/i18n/request.ts
import { createGlintRequestConfig } from '@glintapex/ui/next';
import { routing } from './routing';
export default createGlintRequestConfig(routing, async (locale) => (await import(`../../messages/${locale}.json`)).default);
```

The package brings its own messages under `glint.*` in English, Chinese, Japanese, Korean, German, French and Spanish.

**2. Providers**

```tsx
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { NextIntlClientProvider } from 'next-intl';
import { GlintClientProviders } from '@glintapex/ui';

<AntdRegistry>
  <NextIntlClientProvider locale={locale} messages={messages}>
    <GlintClientProviders accent="#7c3aed" authBase="/auth" themeStorageKey="myapp.theme" orgStorageKey="myapp.org">
      {children}
    </GlintClientProviders>
  </NextIntlClientProvider>
</AntdRegistry>
```

`accent` is one color. Hover, selected, link and dark-mode colors are derived from it so that text keeps a contrast of at least 4.5:1.

**3. Shell**

Describe your pages once. The menu, breadcrumbs, page titles, command palette and keyboard shortcuts all come from this table.

```tsx
import { House, Users } from 'lucide-react';
import { AppShell, AuthGate } from '@glintapex/ui';
import { defineRoutes } from '@glintapex/ui/routes';

const routes = defineRoutes([
  { id: 'home', path: '/', label: 'Home', icon: House, shortcut: 'g h' },
  { id: 'members', path: '/members', label: 'Members', icon: Users, parent: 'home', group: 'Manage' },
]);

<AuthGate>
  <AppShell
    app={{ name: 'My App', logo: <Logo />, accountHref: '/account' }}
    routes={routes}
    pathname={pathname}                  // Without the locale prefix.
    onNavigate={(path) => router.push(path)}
    about={{ version: '1.0.0' }}
  >
    {children}
  </AppShell>
</AuthGate>
```

**4. Pages**

```tsx
import { ListPage } from '@glintapex/ui';

<ListPage
  urlState
  header={{ title: 'Projects', actions: <Button type="primary">New</Button> }}
  search={{ value: q, onChange: setQ }}
  table={{ columns, dataSource: rows, rowKey: 'id', loading }}
  error={error}
  onRetry={reload}
/>
```

`ListPage`, `DetailPage` and `SettingsLayout` cover the usual console pages, including loading, empty and error states.

## Product icons

The package includes the icons of GateGlint, DeskGlint, LocaGlint and LensGlint. Use them by id:

```tsx
import { ProductIcon } from '@glintapex/ui';

<ProductIcon id="desk" size={24} />
```

For your own product, pass the data yourself. The same object works everywhere:

```tsx
import type { ProductIconData } from '@glintapex/ui/brand';

const acme: ProductIconData = {
  name: 'Acme',
  accent: '#7c3aed',
  iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">…</svg>',
  avatarSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">…</svg>',
};

<ProductIcon icon={acme} size={24} />;
export const metadata = createGlintMetadata({ product: acme, appName: 'Acme' }); // @glintapex/ui/next
export const viewport = glintViewport(acme);                                     // @glintapex/ui/next
export const GET = glintIconRoutes({ product: acme }).iconSvg;                   // @glintapex/ui/next/icons
export default () => glintManifest({ product: acme, appName: 'Acme' });          // @glintapex/ui/next/icons
```

- `iconSvg` is the rounded icon with transparent corners. `avatarSvg` fills the whole square.
- The root `<svg>` must declare `width="64" height="64"`.
- The SVG is placed inline in the page. It must be a constant from your code, never user input.
- Without `appName`, the app name is `name` followed by `Glint`.
- An unknown product id, incomplete data, or an accent that is not a color throws an error. Colors may be hex or functional (`rgb()`, `hsl()`, `oklch()`); names such as `red` are not accepted.

## Built-in accounts

Pages for apps that manage their own accounts with [`@glintapex/auth-local`](https://www.npmjs.com/package/@glintapex/auth-local). Use them only when your login mode is `local`; the components do not detect the mode or fall back to anything.

| Component | Where | Purpose |
| --- | --- | --- |
| `LocalSignInPage` | `/login` | Email and password. Then opens `?returnTo=`, same-site paths only |
| `LocalSetupPage` | `/setup` | Creates the first administrator from the setup link |
| `LocalInvitePage` | `/invite` | Accepts an invitation and signs in |
| `LocalResetPage` | `/reset` | Sets a new password from a reset link |
| `LocalPasswordForm` | Account settings | Changes your own password |
| `LocalAccountsPanel` | Members page, administrators only | Invitations, reset links, deactivation and roles |

```tsx
'use client';
import { LocalInvitePage } from '@glintapex/ui';

export default function Page() {
  return <LocalInvitePage logo={<Logo />} appName="My App" signInHref="/login" locales={['en', 'zh']} />;
}
```

- The paths are the defaults of `@glintapex/auth-local`; if you change `pages` there, move the pages too. Render them outside `AuthGate` and `AppShell`. The last two components go inside.
- Requests use the `authBase` of `GlintClientProviders`. To send them elsewhere, pass `client={createLocalAuthClient({ authBase, fetchImpl })}`.
- After signing in, the page loads `returnTo` with a full page load so that the session is read again. Pass `onSignedIn` to do something else. `returnTo` already contains the locale prefix.
- Changing a password also runs your `onDeprovisioned` port. If that revokes API tokens, say so next to `LocalPasswordForm`.
- One-time codes are read only from the part after `#`, kept in memory, and removed from the address bar as soon as the page runs. Error reporting that starts earlier can still record the first address, so remove the code there:

```ts
const redact = <T,>(event: T): T => JSON.parse(JSON.stringify(event).replace(/#code=[\w-]+/g, '#code=removed'));
// For example with Sentry: Sentry.init({ beforeSend: redact, beforeSendTransaction: redact, beforeBreadcrumb: redact })
```

## Errors and cancelling in callbacks

Components that take async callbacks, such as `ConfirmDialog`, share one rule. Throw an `Error` with a translated `message` to show it and keep the dialog open. Return `false` when the user cancelled.

## Compatibility

All `@glintapex` SDK packages share one version number; upgrade them together. During 0.x a minor release may contain breaking changes. See [CHANGELOG.md](./CHANGELOG.md).

## License

Apache-2.0. Product names, logos and icons are not covered by the license; see `NOTICE`.
