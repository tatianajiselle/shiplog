---
title: Legacy CSV import is being retired
date: 2026-11-26
type: deprecation
summary: The old CSV importer will be removed on January 31, 2027. The new importer handles the same files, maps columns automatically and can be undone.
tags: [import]
authors: [mira-k]
pr:
  number: 296
  url: https://example.com/orbit/pull/296
commit: 5d4c3b2a1908f7e6d5c4b3a291807f6e5d4c3b2a
footprint:
  - area: Web app
    files: 3
    additions: 48
    deletions: 6
  - area: Docs
    files: 2
    additions: 71
    deletions: 9
---

## Behavior change

The old CSV importer will be removed on January 31, 2027. The new importer handles the same files, maps columns automatically and can be undone.

## Why

Two importers meant two sets of bugs. Every fix lands in the new importer, so the old one is now the worse choice for everyone still using it.

## What changed

- The legacy importer shows a banner with the removal date and a link to the new flow.
- Usage of the legacy path is now tracked so we can reach the remaining teams before removal.
