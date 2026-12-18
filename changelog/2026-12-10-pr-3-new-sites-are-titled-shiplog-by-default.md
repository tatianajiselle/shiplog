---
title: New sites are titled Shiplog by default
date: 2026-12-10
type: improvement
audience:
  - users
  - developers
summary: Before, a site with no title or description in its config was called "Changelog", described as "What shipped, and why." Now it is called "Shiplog", described as "The intent behind each change."
tags:
  - docs
authors:
  - tatianajiselle
pr:
  number: 3
  url: https://github.com/tatianajiselle/shiplog/pull/3
  title: Coin the shiplog terminology
commit: c6c50d47e494
footprint:
  - area: Docs
    files: 5
    additions: 19
    deletions: 16
  - area: CLI
    files: 2
    additions: 5
    deletions: 5
  - area: Action
    files: 1
    additions: 2
    deletions: 2
  - area: Demo
    files: 1
    additions: 2
    deletions: 2
  - area: Templates
    files: 1
    additions: 2
    deletions: 2
  - area: Site
    files: 1
    additions: 2
    deletions: 1
  - area: Tests
    files: 1
    additions: 1
    deletions: 1
  - area: Tooling
    files: 1
    additions: 1
    deletions: 1
---

## Behavior change

Before, a site with no title or description in its config was called "Changelog", described as "What shipped, and why." Now it is called "Shiplog", described as "The intent behind each change." The fallback description agents read in llms.txt follows suit.

## Why

Name what shiplog makes. A changelog is the log of the change. A shiplog is the intent behind the change.

## What changed

- README opens with the definitions and uses "shiplog" for the site and its entries.
- Default title and description are now "Shiplog" and "The intent behind each change."
- Package, Action and CLI descriptions, the demo config and the agent fallback text follow suit.
- `changelog/`, `changelog.json` and the `## Changelog` PR section keep their names.
