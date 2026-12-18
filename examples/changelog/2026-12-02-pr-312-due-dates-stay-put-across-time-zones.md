---
title: Due dates stay put when you change time zones
date: 2026-12-02
type: fix
summary: Due dates no longer move by a day when you travel or change your time zone. A date you pick is now stored as a date, not as midnight in your local time.
tags: [dates, reliability]
authors: [remy-o]
pr:
  number: 312
  url: https://example.com/orbit/pull/312
commit: 1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e
footprint:
  - area: API
    files: 6
    additions: 144
    deletions: 89
  - area: Database
    files: 2
    additions: 41
    deletions: 3
  - area: Web app
    files: 3
    additions: 37
    deletions: 52
---

## Behavior change

Due dates no longer move by a day when you travel or change your time zone. A date you pick is now stored as a date, not as midnight in your local time.

## Why

A due date is a calendar day, not a moment in time. Storing it as a timestamp meant anyone west of the person who set it saw the previous day.

## What changed

- `due_date` is now a `date` column; a migration backfills it from the old timestamp using the creator's time zone.
- The web app sends and renders plain `YYYY-MM-DD` values.
- Added regression tests for users in UTC−10 and UTC+14.
