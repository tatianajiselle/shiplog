---
name: generate-shiplog
description: Write or fix a pull request description in the shiplog format. Use when opening a pull request, describing one, or fixing shiplog preview warnings.
---

# generate-shiplog

Write the PR body that becomes a shiplog entry. Follow `.github/pull_request_template.md`.

## Sections

1. **Behavior change**: open with one short sentence, under 120 characters, saying what behaves differently now. It is the line under the title on the timeline. Before and after detail goes in a second paragraph. Describe what a user or caller sees, not the implementation. Write `No behavior change.` for refactors, docs, tests and CI.
2. **Why**: optional. Take it from the linked issue or the author. Never guess. Leave it out if neither has one.
3. **What changed**: short bullets from the diff.
4. **Visuals**: the author's images, else snapshot images changed in the diff, else a Mermaid `Before:`/`After:` pair for a changed flow. Leave it out if there is nothing to show.
5. **Changelog**: tick one type. Add `audience:` only to override the areas.

## Steps

1. Read the diff against the base branch, the changed tests (their assertions are the behavior), the title and any linked issue.
2. Draft every section.
3. Show the author the behavior change and the type. Wait for a yes.
4. Write the body to a file. Run `gh pr edit <n> --body-file <file>`, or `gh pr create --body-file <file>` if the author asked to open it.
5. Run `npx github:tatianajiselle/shiplog preview --pr <n> --format json`. Fix each item in `warnings`. Repeat until there are none.

## Style

Plain words. No "This PR". No numbers you didn't measure.
