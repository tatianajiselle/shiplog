---
title: Shiplog is tested on Node.js 26
date: 2026-12-18
type: improvement
audience:
  - operators
summary: CI used to run on Node 20, 22 and 24. It now runs on 20, 22, 24 and 26, and lint runs on 26. Node 20 is still the oldest version supported.
tags:
  - internal
authors:
  - tatianajiselle
pr:
  number: 9
  url: https://github.com/tatianajiselle/shiplog/pull/9
  title: Test on Node 26
commit: 075a67ac4c51
footprint:
  - area: CI
    files: 1
    additions: 2
    deletions: 2
---

## Behavior change

CI used to run on Node 20, 22 and 24. It now runs on 20, 22, 24 and 26, and lint runs on 26. Node 20 is still the oldest version supported.

## What changed

- CI matrix adds Node 26.
- Lint moves from Node 24 to Node 26.
