# @glintapex/help-cli

[简体中文](./README.zh-CN.md)

`glint-help` builds and checks an in-app user manual and release notes. You write Markdown in `docs/help/`; it generates the JSON that the `@glintapex/ui/help` components render, and tells you when the manual or a translation has fallen behind the product.

No runtime dependencies. Requires Node.js 22 or later.

## Install

```bash
npm install --save-dev @glintapex/help-cli
```

## Layout

```
docs/help/
  help.config.json          # configuration
  manifest.json             # written by `bump`: versions, dates, hashes
  ui-surface.snapshot.json  # written by `bump`: routes, message keys, roles
  glossary.<lang>.json      # optional terms, used as [[term]]
  <source language>/        # for example en/
    getting-started.md
    img/shot.png
  <target language>/        # same file names as the source language
  changelog/
    unreleased.md           # add entries here while developing
    releases.<lang>.json    # released versions, written by `stamp`
```

Generated files go to `outDir` and are meant to be committed.

## Configuration

| Field | Meaning |
| --- | --- |
| `sourceLang`, `targetLangs`, `fallbackLang` | Source language, translations, and what to show when a translation is missing |
| `outDir` | Where to write JSON, relative to the config file |
| `publicDir` | Optional. Copies screenshots to `<publicDir>/help-img/<lang>/` |
| `audience` | Allowed `audience` values: an array, or `{ key: { lang: label } }` |
| `messages` | `{ dir, extraDirs?, localeOf? }`: your next-intl messages, used by `{{ui:key}}` |
| `routesDir` | Your Next.js app directory, used to check `{{route:/path}}` and links |
| `roles` | `{ role: messageKey }`, used by `{{role:key}}` |
| `appLocales` | Languages your app supports, checked against the manual |
| `linkScan` | Source directories to scan for `<HelpLink>` and `<HelpDrawer>` targets |
| `staleDays` | Days before an outdated translation blocks a release. Default 14 |
| `requireTranslations` | Treat missing translations as errors. Default false |
| `changelog.requireStamp` | Treat an unstamped version as an error in `check --version`. Default false |

## Writing a chapter

```md
---
title: Inviting members
order: 20
audience: [owner]
---
You can invite people by email.

## Send an invitation {#send}

Open {{route:/members}} and choose {{ui:members.invite}}. Only {{role:owner}} can do this.
See [roles](roles.md#overview).
```

Give every `##` and `###` a stable ASCII `{#id}`. Links from the product depend on it. `{{ui:…}}` takes the label from your messages, so the manual always matches the interface.

## Commands

| Command | What it does |
| --- | --- |
| `glint-help build` | Checks the sources and generates JSON and screenshot copies |
| `glint-help check [--release] [--version x.y.z]` | Runs every check without writing |
| `glint-help bump [major\|minor\|patch]` | Raises the manual version when the content changed |
| `glint-help stamp <x.y.z>` | Moves `unreleased.md` into the released versions |
| `glint-help mark-translated <lang> [slug…]` | Records that a translation matches the current source |
| `glint-help status` | Shows translation progress |

Use `--config <path>` for a config other than `docs/help/help.config.json`. The exit code is 1 when there are errors. On GitHub Actions, problems appear as annotations.

Without `--release`, drift, drafts and outdated translations are warnings, which suits pull requests. With `--release`, drift and drafts are errors, and so are translations older than `staleDays`.

## Release notes

Add one line per change to `changelog/unreleased.md`. The kind is `feature`, `improve`, `fix`, `change` or `notice`:

```md
- feature: You can download invoices as PDF (see [Billing](billing.md#invoices))
- fix: The message for an expired invitation is clearer
```

[HELP-STYLE.md](./HELP-STYLE.md) (Chinese) is the writing guide.

## License

Apache-2.0. Product names and logos are not covered by the license; see `NOTICE`.
