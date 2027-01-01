# @glintapex/contracts

Shared types, schemas and small pure functions for [GateGlint](https://github.com/GlintApex/GateGlint), a self-hosted OpenID Connect identity provider, and the apps that sign in through it.

Most apps do not need this package directly: `@glintapex/auth-server` and `@glintapex/auth-web` already use it. Install it when you handle Gate events yourself, call Gate's service API, or need the token and import formats.

## Install

```bash
npm install @glintapex/contracts
```

Requires Node.js 20.19 or later. ESM and CommonJS builds are included.

## What is inside

| Area | Exports |
| --- | --- |
| Sign-in | `GLINT_SCOPES`, `SCOPE_CLAIMS`, `GlintIdTokenClaims`, `GlintOrgClaim`, `GlintMe`, `normalizeEmail`, `SCREEN_HINTS` |
| Glint IDs | `isUuid`, `formatGlintId`, `parseGlintId` |
| App events | `eventEnvelopeSchema`, `GLINT_EVENT_TYPES`, `GlintEvent` |
| Service events | `serviceEventSchema`, `SERVICE_EVENT_TYPES`, `ServiceEvent` |
| Signatures and secrets | `signPayload`, `verifySignature`, `SIGNATURE_HEADER`, `seal`, `open`, `sha256`, `randomToken` |
| Service API | `SERVICE_SCOPES`, the `SERVICE_ORG_*_PATH` constants and their request and response schemas |
| Federated sign-in | `FEDERATION_PROVIDERS`, `FEDERATION_ISSUERS`, `normalizeGoogleIssuer` |
| Sign-up source | `signupAttributionSchema`, `sanitizeSignupAttribution`, `decodeGlintAttr` |
| Identity import | `identityExportSchema`, `orgMapSchema`, `importMappingSchema` |
| Audit | `AUDIT_ACTIONS`, `auditMessageKey` |
| Public email domains | `PUBLIC_EMAIL_DOMAINS`, `isPublicEmailDomain`, `emailDomain` |

Disposable email detection is a separate entry because its domain list is about 2 MB:

```ts
import { isDisposableEmail } from '@glintapex/contracts/disposable';

const domain = 'mailinator.com';
isDisposableEmail(`someone@${domain}`); // true
```

## Example: verify and parse a Gate event

```ts
import { SIGNATURE_HEADER, eventEnvelopeSchema, verifySignature } from '@glintapex/contracts';

export function handleGateEvent(rawBody: string, headers: Record<string, string | undefined>, secret: string) {
  if (!verifySignature(headers[SIGNATURE_HEADER], rawBody, secret)) throw new Error('bad signature');
  const parsed = eventEnvelopeSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) return; // Unknown event types: acknowledge with 2xx, otherwise later events are held back.
  if (parsed.data.type === 'user.disabled') {
    // End the sessions of parsed.data.data.sub.
  }
}
```

`@glintapex/auth-server` does all of this for you.

## Compatibility

All `@glintapex` SDK packages share one version number; upgrade them together. During 0.x a minor release may contain breaking changes. See [CHANGELOG.md](./CHANGELOG.md) for migration notes.

## License

Apache-2.0. The disposable-domain list comes from an MIT-licensed project; see `dist/THIRD_PARTY_LICENSES.md`. Product names and logos are not covered by the license; see `NOTICE`.
