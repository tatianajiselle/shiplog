---
type: feature
audience: [developers, operators]
---

## Behavior change

Entries now come from a .shiplog file or Claude, not the PR description.

Before, every entry was parsed from the PR description. Now it comes from a `.shiplog/` file the PR commits, else Claude writes it at merge, else the PR title is used.

## What changed

- `ingest` and `preview` take the entry from a `.shiplog/*.md` file the PR adds, then a `--draft` file, then the PR title. The file stays out of the footprint.
- `.shiplog/` files use a small YAML header (`type`, `audience`, `tags`, `stage`, `title`, `summary`, `skip`) in place of the Changelog checkboxes. `shiplog check` validates them.
- The Action gains `anthropic-api-key`. When it is set and the PR has no `.shiplog/` file, Claude Code writes the entry with the generate-shiplog skill. If Claude fails, the entry falls back to the title.
- The generate-shiplog skill writes `.shiplog/<branch>.md` and checks it with `shiplog check`.
- `shiplog init` no longer installs a pull request template, and the repo's own template is gone. The preview no longer reruns when a description is edited.
- README, CONTRIBUTING and the workflow templates describe the new flow.
