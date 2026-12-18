# Contributing

Thanks for helping improve shiplog.

## Setup

```sh
npm ci
npm run dev
```

You need Node.js 20 or newer. `npm run dev` builds the CLI and serves the demo shiplog from `examples/` at http://localhost:4321.

## Before you open a pull request

```sh
npm run check
```

This runs Prettier, Oxlint with `@cloudflare/oxlint-config`, the TypeScript compiler and the Vitest suite, the same as CI. Oxlint loads a TypeScript config, so linting needs Node.js 22.18 or later; `.nvmrc` pins Node 22 for development. The published CLI still supports Node.js 20. Add or update tests for every behavior change; parsing changes need a fixture-based test in `test/`.

## Conventions

- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org): `feat:`, `fix:`, `perf:`, `refactor:`, `docs:`, `test:`, `chore:`. Use `!` for breaking changes.
- **Pull requests** add a `.shiplog/<branch>.md` entry, written by hand or with the `generate-shiplog` skill. Without one, Claude writes the entry at merge.
- **Code** is strict TypeScript. Behavior is documented in tests and docs rather than comments.
- **Dependencies** stay few. Open an issue before adding a runtime dependency.

## Releasing

1. Update the version in `package.json` and merge it to `main`.
2. Push a `vX.Y.Z` tag. The Release workflow runs the tests, bundles the CLI into `dist-action/`, commits it on top of the tag, and moves both `vX.Y.Z` and the major tag (`v0`) to that commit.
3. Publish release notes on GitHub.

Run `npm run bundle` to try the bundle locally. `dist-action/` is ignored on `main`, so it exists only in release tags.
