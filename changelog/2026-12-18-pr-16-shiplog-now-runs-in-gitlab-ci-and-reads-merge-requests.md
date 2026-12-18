---
title: Shiplog now runs in GitLab CI and reads merge requests
date: 2026-12-18
type: feature
audience:
  - developers
  - operators
summary: Before, shiplog only read GitHub pull requests. Now `init --gitlab` adds a GitLab pipeline job that publishes each merged merge request's entry to GitLab Pages.
tags:
  - gitlab
  - ci
authors:
  - tatianajiselle
pr:
  number: 16
  url: https://github.com/tatianajiselle/shiplog/pull/16
  title: Run shiplog in GitLab CI and read merge requests
commit: 00e7bbd87218
footprint:
  - area: CLI
    files: 8
    additions: 483
    deletions: 50
  - area: Tests
    files: 2
    additions: 288
    deletions: 1
  - area: Docs
    files: 2
    additions: 48
    deletions: 10
  - area: Templates
    files: 2
    additions: 52
    deletions: 0
  - area: Site
    files: 2
    additions: 7
    deletions: 5
---

## What changed

- `--host gitlab` (the default when `GITLAB_CI` is true) reads merge requests through the GitLab API with `GITLAB_PUBLISH_TOKEN`.
- `ingest --commit` and `draft --commit` find the merged pull request or merge request for a commit, and do nothing when there is none.
- `init --gitlab` writes `.gitlab/shiplog.yml` with a `pages` job, and includes it from `.gitlab-ci.yml`.
- Entries from GitLab show their merge request as `!N`.
- `repo` in the config accepts GitLab subgroup paths such as `group/subgroup/name`.
