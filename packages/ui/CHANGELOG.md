# @glintapex/ui

## 0.14.1

### Patch Changes

- Documentation changes only. The code is the same as in 0.14.0.
- Updated dependencies
  - @glintapex/auth-web@0.14.1

## 0.14.0

### Minor Changes

- Add pages for built-in accounts served by `@glintapex/auth-local`: `LocalSignInPage`, `LocalSetupPage`, `LocalInvitePage`, `LocalResetPage`, `LocalPasswordForm` and `LocalAccountsPanel`, plus `createLocalAuthClient` for the matching requests. Use them only when your login mode is `local`. Texts are included in all seven languages.

### Patch Changes

- @glintapex/auth-web@0.14.0

## 0.13.0

This changelog starts with this version. Earlier versions were for internal use only.

### Breaking changes

- Built-in product data now covers `gate`, `desk`, `loca` and `lens` only. This affects `PRODUCT_IDS`, `PRODUCT_ICONS`, `ProductId` and `APP_ACCENTS` (which also keeps `demo`). For any other product, pass your own `ProductIconData`:

  | Before | After |
  | --- | --- |
  | `<ProductIcon id="acme" />` | `<ProductIcon icon={acme} />` |
  | `createGlintMetadata({ product: 'acme' })` | `createGlintMetadata({ product: acme })` |
  | `glintViewport('acme')` | `glintViewport(acme)` |
  | `glintManifest({ product: 'acme' })` | `glintManifest({ product: acme })` |
  | `glintIconRoutes({ product: 'acme' })` | `glintIconRoutes({ product: acme })` |
  | `APP_ACCENTS.acme` | `acme.accent` |

- `glintViewport`, `glintManifest` and `glintIconRoutes` throw when they get an unknown product id or an accent that is not a color. Before, `glintViewport('unknown')` returned `unknown` as the theme color. Colors must be hex or functional (`rgb()`, `hsl()`, `oklch()`); names such as `red` are rejected.
- `ProductIconData` no longer has `registered`.
- `ProductIconProps` is now a type alias, not an interface. Use an intersection instead of `extends` if you extended it.

### Added

- `@glintapex/ui/brand`: the `ProductIconData` type and the built-in icon data, with no dependencies.
- `ProductIcon` accepts `icon`; `productIconSvg` and every `product` option accept `ProductIconData`.
- `@glintapex/ui/next/csp`: Content Security Policy and security headers for Next.js.
  - `glintEnforcedCsp` returns the static policy for `headers()` in `next.config`.
  - `glintReportOnlyCsp` and `glintCspNonce` build a strict nonce policy for middleware, in report-only mode.
  - `GLINT_SECURITY_HEADERS` has the general security headers.
  - `summarizeCspReport` and `CSP_REPORT_MAX_BYTES` trim browser reports for logging.
- English README and `NOTICE`; the full Chinese reference moved to `README.zh-CN.md`.
