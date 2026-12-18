---
title: Shiplog publishes its own shiplog
date: 2026-12-18
type: feature
audience:
  - users
summary: Before, the Pages site showed only the demo for a made-up product. Now https://tatianajiselle.github.io/shiplog/ is shiplog's own shiplog, built from this repository's merged pull requests, and the demo moves to /demo/. Every merge to main adds an entry and redeploys.
authors:
  - tatianajiselle
pr:
  number: 13
  url: https://github.com/tatianajiselle/shiplog/pull/13
  title: Publish shiplog's own shiplog to Pages
commit: 91174be2614c
footprint:
  - area: Tooling
    files: 1
    additions: 32
    deletions: 0
  - area: CI
    files: 1
    additions: 16
    deletions: 13
  - area: Docs
    files: 2
    additions: 3
    deletions: 0
---

## Behavior change

Before, the Pages site showed only the demo for a made-up product. Now https://tatianajiselle.github.io/shiplog/ is shiplog's own shiplog, built from this repository's merged pull requests, and the demo moves to /demo/. Every merge to main adds an entry and redeploys.

## What changed

- `shiplog.config.json` sorts shiplog's own files into areas: Site for readers; Agent skill, Templates, CLI and Docs for developers; Action and CI for operators; Tests, Demo and Tooling under the hood.
- `pages.yml` runs this repo's Action on every push to `main`, builds the demo under `/demo/`, and deploys both. It can also be run by hand with a PR number to add a missed entry.
- Every action in the workflow is pinned to a commit SHA.
- README and CHANGELOG.md link to both sites.
- The `shiplog` branch already holds entries for #1, #3, #5, #7, #8, #9 and #11.
