---
title: Timeline view for project roadmaps
date: 2026-12-04
type: feature
stage: beta
summary: Projects can now be viewed as a timeline, so dependencies and slipping dates are visible at a glance instead of buried in a list.
tags: [roadmap, planning]
authors: [mira-k, teo-n]
pr:
  number: 318
  url: https://example.com/orbit/pull/318
commit: 4f1c9e2a7b3d5e6f8091a2b3c4d5e6f708192a3b
footprint:
  - area: Web app
    files: 14
    additions: 1180
    deletions: 96
  - area: Design system
    files: 6
    additions: 412
    deletions: 38
  - area: API
    files: 4
    additions: 236
    deletions: 12
  - area: Docs
    files: 1
    additions: 64
    deletions: 0
visuals:
  - before: media/timeline-before.svg
    after: media/timeline-after.svg
    alt: The Q1 Launch project shown as a task list and as a timeline
    caption: The same project, before and after. Drag to compare.
---

## Behavior change

Projects can now be viewed as a timeline, so dependencies and slipping dates are visible at a glance instead of buried in a list.

## Why

Teams told us the list view hides the thing they care about most during a launch: **what is about to slip and what it will drag with it**. A timeline makes overlap, dependencies and today's position obvious without opening each task.

## What changed

- New **Timeline** toggle on every project, next to List and Board.
- Tasks with a start and due date render as bars; dependencies draw connectors.
- A "Today" marker anchors the view and scrolls into place on open.
- Dragging a bar edge updates the due date with an undo toast.
- Available to workspaces on the beta channel.
