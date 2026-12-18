---
title: The generate-shiplog skill writes the PR body without stopping to ask
date: 2026-12-18
type: improvement
summary: Before, the agent showed the author its behavior change and type, then waited for a yes before writing the body. Now it drafts, writes the body and runs the preview loop in one go. The author edits the PR afterwards if needed.
tags:
  - internal
authors:
  - tatianajiselle
pr:
  number: 14
  url: https://github.com/tatianajiselle/shiplog/pull/14
  title: Let the skill write the PR body without stopping to ask
commit: ec6e5ddac531
footprint:
  - area: Agent skill
    files: 2
    additions: 4
    deletions: 6
  - area: Docs
    files: 1
    additions: 1
    deletions: 1
---

## Behavior change

Before, the agent showed the author its behavior change and type, then waited for a yes before writing the body. Now it drafts, writes the body and runs the preview loop in one go. The author edits the PR afterwards if needed.

## What changed

- The "show the author and wait for a yes" step is removed from the skill and its repo copy.
- The README describes the skill without the confirm step.
