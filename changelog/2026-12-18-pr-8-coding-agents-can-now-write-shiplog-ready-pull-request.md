---
title: Coding agents can now write shiplog-ready pull request descriptions
date: 2026-12-18
type: feature
audience:
  - developers
summary: shiplog init installs a generate-shiplog skill in .claude/skills/ and points AGENTS.md at it. An agent drafts every section from the diff, asks the author to confirm the behavior change and the type, and fixes shiplog preview warnings until there are none.
authors:
  - tatianajiselle
pr:
  number: 8
  url: https://github.com/tatianajiselle/shiplog/pull/8
  title: Add the generate-shiplog agent skill
commit: 56224938c3d8
footprint:
  - area: Agent skill
    files: 4
    additions: 62
    deletions: 0
  - area: Tests
    files: 1
    additions: 29
    deletions: 0
  - area: CLI
    files: 1
    additions: 20
    deletions: 2
  - area: Docs
    files: 1
    additions: 11
    deletions: 7
visuals:
  - diagram:
      before: |-
        flowchart LR
          A[Author writes the PR body] --> B[shiplog preview]
          B -->|warnings| A
      after: |-
        flowchart LR
          D[Diff, tests, issue] --> S[generate-shiplog drafts]
          S --> C{Author confirms behavior change and type}
          C --> P[shiplog preview]
          P -->|warnings| S
---

## Behavior change

`shiplog init` installs a `generate-shiplog` skill in `.claude/skills/` and points `AGENTS.md` at it. An agent drafts every section from the diff, asks the author to confirm the behavior change and the type, and fixes `shiplog preview` warnings until there are none.

## Why

A shiplog is only as good as its pull request descriptions, so agents need one reliable way to write them.

## What changed

- New skill at `templates/skills/generate-shiplog/SKILL.md`, shipped in the package.
- `shiplog init` copies the skill and creates `AGENTS.md`, or appends the note to an existing one. Running it again never adds the note twice.
- shiplog uses the same skill on its own repo. A test fails if that copy drifts from the shipped one.
- README lists the new files and mentions the skill under Writing a good PR.
