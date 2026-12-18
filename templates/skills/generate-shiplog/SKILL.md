---
name: generate-shiplog
description: Write the shiplog entry for a change. Use when a change is ready for a pull request, when asked to write the shiplog entry, or to fix problems that shiplog check reports.
---

# generate-shiplog

Write the shiplog entry for this change to `.shiplog/<branch>.md`, using the branch name with slashes as dashes, unless you are given another path.

## Format

```md
---
title: Search results appear while you type.
summary: Before, you pressed Enter and waited. Now results update after each keystroke.
type: improvement
---

## Why

Typing a query and waiting felt slow.

## What changed

- The search input runs the query after each keystroke.
```

## Header

- `title`: what behaves differently now, in one sentence under 80 characters. Describe what a user or caller sees, not the implementation.
- `summary`: the before and after, under 280 characters.
- `type`: one of feature, fix, improvement, breaking, deprecation, security.
- Optional: `audience` (users, developers, operators) only to override the areas in `shiplog.config.json`, `tags`, `stage` (alpha, beta, ga), and `visuals`: a list of `{ before, after }` image pairs, `{ src }` images, or `{ diagram: { before, after } }` Mermaid sources, each with an optional `caption`.
- No behavior change (refactors, docs, tests, CI): say what changed inside in `title` and add `tags: [internal]`. `skip: true` leaves the change out entirely.

## Body

1. **Why**: optional. Take it from the linked issue or what the author said. Never guess. Leave it out if neither has one.
2. **What changed**: short bullets from the diff.

For visuals, use the author's screenshots, else snapshot images changed in the diff, else a Mermaid before/after of a changed flow.

## Steps

1. Read the diff against the base branch, the changed tests (their assertions are the behavior), the commit messages and any linked issue.
2. Write the file.
3. Run `npx github:tatianajiselle/shiplog check`. Fix every problem it reports.
4. Commit the file with the change.

## Style

Plain words. No "This PR". No numbers you didn't measure.
