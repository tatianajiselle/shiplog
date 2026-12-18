---
title: Dark mode for the mobile app
date: 2026-11-24
type: feature
stage: alpha
summary: The mobile app follows your system appearance, with a dark palette tuned for contrast on OLED screens.
tags: [mobile, theming]
authors: [ines-d]
pr:
  number: 292
  url: https://example.com/orbit/pull/292
commit: 8f9e0d1c2b3a49586f7e8d9c0b1a2938475f6e7d
footprint:
  - area: Mobile
    files: 22
    additions: 640
    deletions: 410
  - area: Design system
    files: 8
    additions: 290
    deletions: 75
visuals:
  - before: media/mobile-light.svg
    after: media/mobile-dark.svg
    alt: The Today screen in the light and dark palettes
    caption: Today screen in the light palette (before) and the new dark palette (after).
---

## Behavior change

The mobile app follows your system appearance, with a dark palette tuned for contrast on OLED screens.

## Why

Most mobile sessions happen in the evening, and a bright screen is the first thing people mention in reviews. Respecting the system setting is table stakes.

## What changed

- Every color in the mobile app now comes from semantic design tokens.
- The app listens for appearance changes and re-themes without a restart.
- Contrast was checked against WCAG AA for all text tokens in both palettes.
