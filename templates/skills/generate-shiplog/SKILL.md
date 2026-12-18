---
name: generate-shiplog
description: Write the shiplog entry for a change. Use when a change is ready for a pull request, when asked to write the shiplog entry, or to fix problems that shiplog check reports.
---

# generate-shiplog

Write the shiplog entry for this change to `.shiplog/<branch>.md`, using the branch name with slashes as dashes, unless you are given another path.

## Format

```md
---
type: improvement
---

## Behavior change

Search results appear while you type.

Before, you pressed Enter and waited. Now results update after each keystroke.

## Why

Typing a query and waiting felt slow.

## What changed

- The search input runs the query after each keystroke.
```

## Header

- `type`: one of feature, fix, improvement, breaking, deprecation, security.
- Optional: `audience` (users, developers, operators) only to override the areas in `shiplog.config.json`, `tags`, `stage` (alpha, beta, ga), and `skip: true` to leave the change out.

## Sections

1. **Behavior change**: the first line is the entry title, one sentence under 80 characters saying what behaves differently now. The next paragraph is the summary: the before and after. Describe what a user or caller sees, not the implementation. Write `No behavior change.` for refactors, docs, tests and CI.
2. **Why**: optional. Take it from the linked issue or what the author said. Never guess. Leave it out if neither has one.
3. **What changed**: short bullets from the diff.
4. **Visuals**: optional. The author's screenshots in a `| Before | After |` table, else snapshot images changed in the diff, else a Mermaid `Before:`/`After:` pair for a changed flow.

## Steps

1. Read the diff against the base branch, the changed tests (their assertions are the behavior), the commit messages and any linked issue.
2. Write the file.
3. Run `npx github:tatianajiselle/shiplog check`. Fix every problem it reports.
4. Commit the file with the change.

## Style

Plain words. No "This PR". No numbers you didn't measure.
