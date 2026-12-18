---
title: Summaries built from a list show only its first item
date: 2026-12-15
type: improvement
summary: Before, a PR with no intent got a summary that ran every bullet of What changed together. Now the summary is the first bullet. Migration, Rollout and Notes headings in templated PRs are no longer copied into entries.
authors:
  - tatianajiselle
pr:
  number: 5
  url: https://github.com/tatianajiselle/shiplog/pull/5
  title: Keep entries to intent and what changed
commit: f7b1bdcbc3f8
footprint:
  - area: Tests
    files: 2
    additions: 21
    deletions: 0
  - area: CLI
    files: 2
    additions: 10
    deletions: 6
  - area: Docs
    files: 1
    additions: 6
    deletions: 7
  - area: Demo
    files: 2
    additions: 2
    deletions: 7
  - area: Templates
    files: 2
    additions: 2
    deletions: 2
---

## Behavior change

Before, a PR with no intent got a summary that ran every bullet of What changed together. Now the summary is the first bullet. Migration, Rollout and Notes headings in templated PRs are no longer copied into entries; that content belongs under What changed.

## Why

The PR contract should have one place for each kind of information. The optional sections overlapped with What changed.

## What changed

- The parser no longer recognises Migration, Rollout, Notes, Risks or Breaking changes headings in templated PRs, so they are not carried into entries. Untemplated PR bodies still keep their sections under What changed.
- The PR templates and README no longer mention those sections.
- The two demo entries that used them now put that content under What changed.
- When the summary falls back to What changed and it starts with a list, the summary is the first item instead of every item run together. Entry page openings use the same function.
- New tests for both.
