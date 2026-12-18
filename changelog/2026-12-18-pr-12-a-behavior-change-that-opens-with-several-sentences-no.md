---
title: A behavior change that opens with several sentences no longer becomes the entry title
date: 2026-12-18
type: improvement
summary: "Before, any first paragraph under 120 characters became the title, so three short sentences turned into one run-on headline. Now the headline has to be one sentence. If it isn't, the entry keeps the PR title, and the preview warns: \"Open with a one-sentence headline\"."
authors:
  - tatianajiselle
pr:
  number: 12
  url: https://github.com/tatianajiselle/shiplog/pull/12
  title: Use the headline as the title only when it is one sentence
commit: a7330c0ee48e
footprint:
  - area: Tests
    files: 1
    additions: 12
    deletions: 0
  - area: CLI
    files: 1
    additions: 6
    deletions: 2
  - area: Agent skill
    files: 2
    additions: 2
    deletions: 2
  - area: Templates
    files: 2
    additions: 2
    deletions: 2
  - area: Docs
    files: 1
    additions: 1
    deletions: 1
---

## Behavior change

Before, any first paragraph under 120 characters became the title, so three short sentences turned into one run-on headline. Now the headline has to be one sentence. If it isn't, the entry keeps the PR title, and the preview warns: "Open with a one-sentence headline".

## What changed

- The headline rule rejects a first paragraph with a sentence break.
- The warning, PR templates, README and skill now say one sentence.
- A test covers a two-sentence opener.
