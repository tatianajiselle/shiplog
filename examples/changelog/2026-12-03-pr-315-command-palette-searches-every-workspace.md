---
title: Command palette searches across every workspace
date: 2026-12-03
type: improvement
stage: ga
summary: Press ⌘K once to find any task, project or doc in every workspace you belong to, grouped by workspace and ranked by recency.
tags: [search, navigation]
authors: [sana-v]
pr:
  number: 315
  url: https://example.com/orbit/pull/315
commit: 9a8b7c6d5e4f30211a2b3c4d5e6f7a8b9c0d1e2f
footprint:
  - area: Web app
    files: 7
    additions: 388
    deletions: 141
  - area: API
    files: 5
    additions: 302
    deletions: 77
  - area: Database
    files: 2
    additions: 58
    deletions: 0
visuals:
  - src: media/command-palette.svg
    alt: Command palette with results for "deploy" grouped by workspace
    caption: Results are grouped by workspace, with the best match preselected.
---

## Behavior change

Press ⌘K once to find any task, project or doc in every workspace you belong to, grouped by workspace and ranked by recency.

## Why

People in more than one workspace were switching back and forth just to search. Search should follow the person, not the workspace they happen to have open.

## What changed

- The palette now queries every workspace you can access in parallel.
- Results are grouped by workspace and ranked by recency, then by text match.
- A new composite index keeps cross-workspace queries under 80 ms at p95.
