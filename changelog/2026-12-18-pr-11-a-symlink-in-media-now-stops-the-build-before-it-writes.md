---
title: A symlink in media now stops the build before it writes anything
date: 2026-12-18
type: fix
audience:
  - developers
summary: Before, the build stopped partway through and left a half-written site behind. The test for this failed about one run in six. Now the build checks media first and leaves the output folder untouched. shiplog check reports the same error, so the PR preview catches it before merge.
authors:
  - tatianajiselle
pr:
  number: 11
  url: https://github.com/tatianajiselle/shiplog/pull/11
  title: Reject linked media before writing the site
commit: f9d4df387b24
footprint:
  - area: CLI
    files: 1
    additions: 6
    deletions: 0
  - area: Tests
    files: 1
    additions: 4
    deletions: 1
---

## Behavior change

Before, the build stopped partway through and left a half-written site behind. The test for this failed about one run in six. Now the build checks media first and leaves the output folder untouched. `shiplog check` reports the same error, so the PR preview catches it before merge.

## What changed

- The media walk rejects symbolic links, and the build runs it before preparing the output folder.
- The test asserts that no site folder is created, and that `check` reports the link.
