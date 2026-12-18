---
title: The build and the Action refuse inputs that could publish runner files
date: 2026-12-18
type: security
audience:
  - operators
  - developers
summary: Before, a symbolic link in changelog/media could copy any file on the runner into the Pages site, and the Action accepted any branch name. Now the build refuses linked media, the branch input is validated, and every action and the Mermaid script are pinned to exact versions.
tags:
  - security
authors:
  - tatianajiselle
pr:
  number: 1
  url: https://github.com/tatianajiselle/shiplog/pull/1
  title: Adopt @cloudflare/oxlint-config and harden the build
commit: 732fcacf2ea5
footprint:
  - area: Tooling
    files: 5
    additions: 854
    deletions: 404
  - area: CLI
    files: 18
    additions: 501
    deletions: 296
  - area: Site
    files: 13
    additions: 408
    deletions: 217
  - area: Tests
    files: 11
    additions: 80
    deletions: 38
  - area: CI
    files: 4
    additions: 11
    deletions: 10
  - area: Templates
    files: 3
    additions: 6
    deletions: 6
  - area: Action
    files: 1
    additions: 7
    deletions: 2
  - area: Docs
    files: 1
    additions: 1
    deletions: 1
---

## Behavior change

Before, a symbolic link in `changelog/media` could copy any file on the runner into the Pages site, and the Action accepted any branch name. Now the build refuses linked media, the `branch` input is validated, and every action and the Mermaid script are pinned to exact versions.

## Why

Shiplog reads untrusted pull request content and publishes from CI, so it should be safe to run before the first public release. Contributors also get one shared, type-aware lint setup that runs much faster than ESLint and catches unsafe casts where that content is read.

## What changed

- Replace ESLint and typescript-eslint with Oxlint and `@cloudflare/oxlint-config`, type-aware through `tsrs`. `npm run lint` is now `oxlint .`.
- Follow the preset's migration guide: one baseline commit with the 19 failing rules off, then one commit per rule.
  - 16 rules are enabled with fixes. In `src`, eleven narrowing casts became type guards or constant lookups.
  - 3 rules stay off: `no-conditional-empty-object-spread`, `no-known-value-widening` and `no-unsafe-dictionary-type`. Each commit message explains why.
  - Scoped exceptions: tests skip `no-unsafe-type-assertion` and `consistent-function-scoping`. The browser script skips `prefer-top-level-await` and `no-instanceof`.
- Lint needs Node 22.18 or later to load `oxlint.config.ts`, so `.nvmrc` moves to 22 and CI lints on the Node 24 job. Tests and builds still run on Node 20, 22 and 24, and the CLI still supports Node 20.
- The build refuses symbolic links in `changelog/media`, so a link can't publish runner files through the Pages artifact.
- The default Mermaid script is pinned to 11.17.2.
- The Action validates its `branch` input.
- All third-party actions are pinned to commit SHAs.
