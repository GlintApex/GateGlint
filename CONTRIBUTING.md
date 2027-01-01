# Contributing

Thank you for your help. Bug reports, questions and pull requests are welcome.

## How this repository works

The maintainers develop these packages in an internal repository, which is the source of truth. This repository is a one-way export of it.

This means that pull requests are not merged here directly. If a maintainer accepts your change, they apply it to the internal repository and it appears here with the next export. Your pull request is then closed with a note. Direct commits to this repository would be overwritten by the next export.

## Before you open a pull request

1. For anything larger than a small fix, open an issue first so that we can agree on the approach.
2. Run the checks:

   ```bash
   pnpm install --frozen-lockfile
   pnpm build
   pnpm typecheck
   pnpm test
   ```

   CI runs the same commands on your pull request with Node.js 22 and 24.

3. Add or update tests for the behavior you change.
4. Do not change version numbers or changelogs. Maintainers do that when they release.

Some compatibility tests, for example with a real PostgreSQL database and with NestJS 10, run only in the internal repository. A maintainer runs them on your change.

By submitting a contribution you agree that it is licensed under the [Apache License 2.0](./LICENSE).

## Security problems

Do not open a public issue. Follow [SECURITY.md](./SECURITY.md).
