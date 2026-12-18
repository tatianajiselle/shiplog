# Architecture

shiplog is a small TypeScript CLI with three jobs: turn pull requests into entries, validate entries, and render entries into a static site. The GitHub Action and the GitLab CI template are thin shell wrappers around the same CLI.

## Data flow

```mermaid
flowchart TD
  PR[gh pr view or the GitLab API] --> Parse[pr: .shiplog file, Claude draft or title, footprint]
  Parse --> Write[ingest: write changelog/*.md]
  Hand[Hand-written entries] --> Load
  Write --> Load[entries: parse frontmatter + validate]
  Config[shiplog.config.json] --> Load
  Load --> Render[render: pages, feeds, assets]
  Render --> Site[(static site)]
```

## Modules

| Module                   | Responsibility                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `src/schema.ts`          | Zod schemas and types for entry frontmatter; change types and stages                |
| `src/config.ts`          | Loads and validates `shiplog.config.json`, fills defaults                           |
| `src/frontmatter.ts`     | Splits and serializes `---` YAML frontmatter with the `yaml` core schema            |
| `src/entries.ts`         | Reads a directory of entries, aggregates every validation error, sorts and groups   |
| `src/markdown-parts.ts`  | Plain-text summaries and truncation                                                 |
| `src/source.ts`          | Finds and validates a pull request's `.shiplog/` file or Claude draft               |
| `src/draft.ts`           | `shiplog draft`: runs Claude Code with the skill and the diff, checks the entry     |
| `src/host.ts`            | One interface over GitHub and GitLab: read, diff, list, find by commit              |
| `src/github.ts`          | GitHub through the `gh` CLI                                                         |
| `src/gitlab.ts`          | GitLab REST client; maps a merge request to the pull request shape                  |
| `src/pr.ts`              | Converts a GitHub pull request into an entry: type, title, summary, tags, footprint |
| `src/api.ts`             | Zod schema for `changelog.json`; the published JSON Schema is generated from it     |
| `src/render/`            | Escaping HTML templates, Markdown rendering, pages, feeds, stylesheet               |
| `src/render/activity.ts` | Weekly change counts and the activity bar chart on subsystem and audience cards     |
| `src/render/agents.ts`   | `llms.txt`, `llms-full.txt`, per-entry Markdown and `changelog.json`                |
| `src/client/`            | Browser script: theme toggle, filters, search, progressive reveal, sliders          |
| `src/cli.ts`             | Argument parsing and command dispatch                                               |
| `action.yml`             | Composite action: install, resolve PR, draft, ingest into the data branch, build    |

## Design decisions

- **Entries are files, not API calls at build time.** Builds are reproducible and offline, entries can be edited by hand, and history lives in git.
- **A separate data branch.** The action commits entries to `shiplog` by default so it never needs to bypass branch protection on `main`, and it never triggers CI on the code branch.
- **The GitHub CLI as the API client.** `gh pr view --json` returns a stable, documented shape and handles auth and pagination.
- **GitLab through `fetch`.** GitLab CI images rarely have a GitLab CLI, so `src/gitlab.ts` calls the REST API directly and turns each merge request into the same pull request shape. Everything after that is shared.
- **Errors are aggregated.** `check` and `build` report every invalid entry at once, with file and field, instead of stopping at the first.
- **One schema for the JSON API.** `changelog.schema.json` is generated from the same zod schema the tests validate the output against, so the two cannot drift.
- **No framework runtime.** Pages are rendered with tagged templates at build time. The browser script is progressive enhancement: without it, every entry is still visible and readable.

## Security model

Entry content comes from pull request descriptions, which outside contributors can write. The generated site is treated as rendering untrusted input.

- **Markdown:** `markdown-it` runs with `html: false`, so raw HTML in an entry is shown as text, never injected. GitHub's pasted `<img>` tags are converted to Markdown images during ingest.
- **Templates:** every interpolated value goes through an escaping `html` tagged template. Unescaped output is only possible through an explicit `raw()` call on already-rendered Markdown.
- **URLs:** visuals and links accept only http(s) and relative URLs. `javascript:`, `vbscript:`, `data:` and `file:` are rejected at the schema level and by the Markdown link validator.
- **Frontmatter:** parsed with `yaml` using the core schema. There is no `gray-matter`, whose JavaScript frontmatter engine evaluates code.
- **Config values in CSS:** the accent and area colors must match `#rrggbb`, so config cannot inject CSS.
- **Action:** every input reaches shell scripts through environment variables, never through `${{ }}` interpolation inside `run:` blocks, which closes the script-injection path from PR titles and bodies. PR numbers are validated as integers before use.
- **Local server:** `shiplog serve` resolves paths inside the served directory and refuses traversal.
