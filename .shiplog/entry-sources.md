---
title: Entries now come from a .shiplog file or Claude, not the PR description.
summary: Before, every entry was parsed from the PR description. Now it comes from a .shiplog file the PR commits, else Claude writes it at merge, else the PR title is used.
type: breaking
audience: [developers, operators]
---

## What changed

- A `.shiplog/*.md` file is the entry minus the pull request details: a header with `title`, `summary`, `type` and optional `audience`, `tags`, `stage` and `skip`, then a Markdown body whose `## Visuals` section becomes the slider and figures. `shiplog check` validates every file.
- New `shiplog draft` runs Claude Code with the generate-shiplog skill and the PR diff, checks the result and writes it out. It works in any pipeline that has `claude` and an API key, and does nothing when the PR adds a `.shiplog/` file.
- `ingest` and `preview` take the entry from the `.shiplog/` file, then a `--draft` file, then the PR title. The file stays out of the footprint.
- The Action gains `anthropic-api-key`, which runs `shiplog draft` at merge. If Claude fails, the entry falls back to the title.
- The PR description parser is gone: no section aliases, Changelog checkboxes or directives. `shiplog init` no longer installs a pull request template, and the preview no longer reruns when a description is edited.
