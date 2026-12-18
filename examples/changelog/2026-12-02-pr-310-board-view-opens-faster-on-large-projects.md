---
title: Board view opens 3× faster on large projects
date: 2026-12-02
type: improvement
summary: Boards with more than a thousand cards now render in under a second by virtualizing columns and streaming cards in the order you'll see them.
tags: [boards, performance]
authors: [teo-n]
pr:
  number: 310
  url: https://example.com/orbit/pull/310
commit: 7e6d5c4b3a291807f6e5d4c3b2a19087f6e5d4c3
footprint:
  - area: Web app
    files: 9
    additions: 521
    deletions: 388
  - area: API
    files: 3
    additions: 119
    deletions: 24
  - area: Design system
    files: 2
    additions: 66
    deletions: 18
visuals:
  - before: media/board-before.svg
    after: media/board-after.svg
    alt: A 1,240-card board loading before and after the change
    caption: Median time to interactive on a 1,240-card board went from 3.1 s to 0.9 s.
---

## Behavior change

Boards with more than a thousand cards now render in under a second by virtualizing columns and streaming cards in the order you'll see them.

## Why

Large boards are where the most active teams live, and they were the slowest screen in the product. Speed here is a retention problem, not a nice-to-have.

## What changed

- Columns only render the cards in view, plus a small overscan buffer.
- The board endpoint streams cards column by column instead of returning one large payload.
- Card components are memoized on their own fields, so one edit no longer re-renders the board.

| Board size  | Before | After |
| ----------- | ------ | ----- |
| 200 cards   | 0.8 s  | 0.4 s |
| 1,240 cards | 3.1 s  | 0.9 s |
| 5,000 cards | 11.4 s | 1.6 s |
