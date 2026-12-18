---
title: Clearer empty states across the app
date: 2026-11-20
type: improvement
summary: Empty projects, boards and inboxes now explain what belongs there and offer the one action that fills them.
tags: [onboarding, ux]
authors: [mira-k]
pr:
  number: 284
  url: https://example.com/orbit/pull/284
commit: 3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f
footprint:
  - area: Web app
    files: 8
    additions: 236
    deletions: 120
  - area: Design system
    files: 3
    additions: 102
    deletions: 14
  - area: Mobile
    files: 4
    additions: 88
    deletions: 41
---

## Behavior change

Empty projects, boards and inboxes now explain what belongs there and offer the one action that fills them.

## Why

New users were landing on blank screens with no next step. An empty state is the best moment to teach the product.

## What changed

- One `EmptyState` component in the design system, used on web and mobile.
- Each screen gets a sentence of guidance and a single primary action.
