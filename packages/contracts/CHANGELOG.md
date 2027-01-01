# @glintapex/contracts

## 0.14.1

### Patch Changes

- Documentation changes only. The code is the same as in 0.14.0.

## 0.14.0

No changes in this release.

## 0.13.0

This changelog starts with this version. Earlier versions were for internal use only.

### What is included

- Token claims and scopes, Glint IDs, app and service events, request signatures, the Gate service API, federated sign-in constants, sign-up source parsing, identity import formats and audit actions.
- `@glintapex/contracts/disposable`: disposable email detection.

### Changed

- The package now contains only what Gate and its clients need. Exports unrelated to Gate were removed, together with the `jose` dependency.
- Added an English README, `NOTICE`, and the license of the disposable-domain list (`dist/THIRD_PARTY_LICENSES.md`).
