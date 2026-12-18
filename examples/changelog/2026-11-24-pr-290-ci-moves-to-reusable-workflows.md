---
title: CI moves to reusable workflows
date: 2026-11-24
type: improvement
summary: Every package now uses the same reusable lint, test and build workflow, cutting median CI time from 14 to 6 minutes.
tags: [ci, internal, developer-experience]
authors: [teo-n]
pr:
  number: 290
  url: https://example.com/orbit/pull/290
commit: 2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d
footprint:
  - area: Infra
    files: 12
    additions: 214
    deletions: 498
  - area: Docs
    files: 1
    additions: 28
    deletions: 4
---

## Behavior change

Every package now uses the same reusable lint, test and build workflow, cutting median CI time from 14 to 6 minutes.

## Why

Eleven nearly identical workflow files had drifted apart, and fixing CI meant fixing it eleven times. One reusable workflow keeps every package on the same checks.

## What changed

- A single `ci.yml` reusable workflow with caching for dependencies and build outputs.
- Packages call it with their own path filter, so unrelated changes skip their jobs.
