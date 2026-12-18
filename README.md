# shiplog

**What behaves differently, and since when.**

A **changelog** is the log of the code: what changed, and when.<br>
A **shiplog** is the log of the behavior: what behaves differently, who notices, and where it landed.

Commit logs and changelogs say what changed in the code. A shiplog records what changed in the behavior. Every pull request that merges to `main` becomes a shiplog entry with its behavior change, a before/after slider for anything visual, and a footprint of the parts of the system it touched. The result is a fast static site, in light mode and a violet dark mode, with bundled open-licensed fonts, that anyone on the team can scan to see what shipped and what it changed.

See it live: [shiplog's own shiplog](https://tatianajiselle.github.io/shiplog/), built from this repository's pull requests, and a [demo](https://tatianajiselle.github.io/shiplog/demo/) for a made-up product.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/shiplog-dark.png">
    <img alt="A shiplog: entries grouped by day, each with a type badge, a behavior change summary, a before/after slider and a footprint bar" src="docs/shiplog-light.png" width="860">
  </picture>
</p>

- **Behavior first.** Every entry's title is one sentence on what behaves differently. Claude writes it from the merged diff, or you commit it with the change. Refactors are tagged internal and land under the hood.
- **Visual MRs.** Paste screenshots into a Before/After table and the entry gets an accessible comparison slider.
- **Diagrams for changes you can't screenshot.** Mermaid blocks render as diagrams that follow the theme, and a Before/After pair sits side by side.
- **System footprint.** Changed files map to named areas of your codebase (or top-level directories), drawn as a proportional bar.
- **Three ways to read it.** A timeline by date, a Subsystems view with a card per area, and an Audiences view (End users, Developers, Operators). Each card shows twelve weeks of activity and leads to that group's full history.
- **Filters in a sidebar.** Search, a date range with 7, 30 and 90 day presets, and checkbox filters for type, subsystem and audience sit beside the feed and are kept in the URL. On phones they fold into one Filter button.
- **New since your last visit.** Returning readers see a count and a New badge on what shipped since they last looked, with a one-click filter. It is stored in the browser only.
- **Zero lock-in.** Entries are plain Markdown with YAML frontmatter. You can edit, backfill or write them by hand.
- **Readable by people and agents.** Every site ships `llms.txt`, a Markdown copy of each change, a versioned `changelog.json` with its JSON Schema, and schema.org data in each page. Entry pages have Copy as Markdown for pasting into an agent or a thread.
- **Static and fast.** No framework runtime. One small script handles filtering, search and theme. Ships Atom and JSON feeds.
- **Safe by default.** Raw HTML in Markdown is disabled, templates escape every value, and only http(s) and relative URLs are allowed.

## Quick start

shiplog is not on npm yet. Run it straight from GitHub:

```sh
npx github:tatianajiselle/shiplog init
```

This scaffolds the following files and never overwrites without `--force`:

| File                                       | Purpose                                                               |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `shiplog.config.json`                      | Site title, areas of your codebase, ingest rules                      |
| `.github/workflows/shiplog.yml`            | Ingests each merged PR and deploys to GitHub Pages                    |
| `.github/workflows/shiplog-preview.yml`    | Renders the would-be entry on every open PR                           |
| `changelog/media/.gitkeep`                 | Home for images you commit alongside entries                          |
| `.claude/skills/generate-shiplog/SKILL.md` | Agent skill that writes the shiplog entry for a change                |
| `AGENTS.md`                                | Points other coding agents at the skill (appended if the file exists) |

Then, in your repository settings, set **Pages → Source** to **GitHub Actions**. Merge a PR and your shiplog goes live.

To have Claude write each entry, add an `ANTHROPIC_API_KEY` repository secret. Without it, an entry uses the PR title unless the PR commits a `.shiplog/` file.

On GitLab, run `init --gitlab` instead. See [GitLab CI](#gitlab-ci).

To seed your shiplog with your history:

```sh
npx github:tatianajiselle/shiplog backfill --limit 50
npx github:tatianajiselle/shiplog build && npx github:tatianajiselle/shiplog serve
```

## How it works

```mermaid
flowchart LR
  A[PR merged to main] --> B[shiplog action]
  B -->|.shiplog file, Claude or PR title| C[Entry header and body,\nplus PR details]
  C --> D[(shiplog branch\nchangelog/*.md)]
  D --> E[shiplog build]
  E --> F[Static site + feeds]
  F --> G[GitHub Pages]
```

1. On each push to `main`, the action finds the merged PR for that commit.
2. It takes the entry from a `.shiplog/*.md` file the PR adds. Without one, Claude writes it from the merged diff when the action has an API key, and otherwise the PR title is used. Areas, footprint, author and date come from the PR. The result is `changelog/<date>-pr-<n>-<slug>.md`.
3. The entry is committed to a separate `shiplog` branch, so branch protection on `main` is never in the way.
4. The site is rebuilt from every entry and deployed to GitHub Pages.

Open PRs get a **Shiplog preview** job that renders the PR's `.shiplog/` file exactly as it will be ingested. Set `strict: true` to fail the check when the entry has warnings, such as a PR with no `.shiplog/` file.

## Where entries come from

The PR description is never read. Each merged PR gets its entry from the first of these:

1. **A `.shiplog/*.md` file the PR adds.** Write it yourself, or ask your coding agent: `shiplog init` installs the `generate-shiplog` skill, which reads the diff, writes `.shiplog/<branch>.md` and checks it with `shiplog check`. The PR preview renders it, so reviewers see the entry before merge, and no API key is used.
2. **Claude, at merge.** With `anthropic-api-key` set on the action, `shiplog draft` runs Claude Code with the same skill on the merged diff. Claude can read the checkout but not change it, and the draft must pass the same checks as a committed file.
3. **The PR title**, with areas and footprint from the diff.

A `.shiplog/` file is an entry without the pull request details:

```md
---
title: Search returns in under 300 ms on any workspace.
summary: Results used to take several seconds on large workspaces and often timed out. Now they return in under 300 ms.
type: improvement
stage: beta
audience: [users]
tags: [search, performance]
---

## Why

Search felt broken on large workspaces, so people stopped using it.

## What changed

- Search queries hit a prebuilt index instead of scanning documents
- The index rebuilds incrementally on save

## Visuals

| Before                  | After                   |
| ----------------------- | ----------------------- |
| ![Slow search](old.png) | ![Fast search](new.png) |
```

| Field      | Required | Notes                                                                        |
| ---------- | -------- | ---------------------------------------------------------------------------- |
| `title`    | yes      | One sentence, up to 120 characters, on what behaves differently              |
| `summary`  | yes      | The before and after, up to 280 characters                                   |
| `type`     | no       | `feature` `fix` `improvement` `breaking` `deprecation` `security`; see below |
| `stage`    | no       | `alpha` `beta` `ga`                                                          |
| `audience` | no       | Any of `users` `developers` `operators`; overrides the areas' audiences      |
| `tags`     | no       | Added to the tags from labels and the title                                  |
| `skip`     | no       | `true` leaves the PR out; then nothing else is needed                        |

The body is Markdown, kept as the entry's write-up. Author, date, PR link, commit and footprint come from the PR. `shiplog check` validates every `.shiplog/` file.

A `## Visuals` section in the body becomes the entry's visuals: a `| Before | After |` table of images becomes a slider, and other images become figures. Images pasted by GitHub as `<img>` tags work. Outside a table, `Before:` and `After:` labels also pair two images, or two Mermaid diagrams:

````markdown
## Visuals

Before:

```mermaid
flowchart LR
  Worker --> Queue --> API
```

After:

```mermaid
flowchart LR
  Worker --> API
```
````

For backend, data and infrastructure changes, a diagram of the flow before and after is often the clearest picture of what shipped. Mermaid blocks in the body render inline. Diagrams render in the browser with Mermaid from a CDN by default; set `diagrams.script` to serve it yourself. Without JavaScript, the diagram source is shown instead.

**Change type** is decided in this order:

1. `type` in the entry header
2. A `!` breaking marker in a conventional-commit title (`feat!: …`)
3. A label mapped in `ingest.labels`
4. The conventional-commit prefix of the title (`feat`, `fix`, `perf`, `refactor`, `chore`, `docs`, …). The scope becomes a tag.
5. `improvement` when every changed file is docs, tests or CI, or the prefix is `chore`, `refactor`, `ci` and the like
6. A leading verb in the title (`Fix …`, `Add …`, `Speed up …`, `Deprecate …`)
7. `ingest.defaultType`

The six types are Feature, Bug fix, Improvement, Breaking, Deprecation and Security. Two kinds of change are tags instead of types: `performance` (from a `perf:` prefix, a "Speed up …" title or a `performance` label) and `internal` (docs, tests or CI only, chore-style prefixes, or labels such as `dependencies`). Map more labels to tags with `ingest.labelTags`.

**Skipped PRs:** any PR with a skip label (`skip-changelog`, `no-changelog`), `skip: true` in the entry header, or a bot author.

## Entry format

Entries are Markdown files with YAML frontmatter. You can write them by hand (`shiplog new "Title"`) as well as generate them.

```md
---
title: Search returns in under 300 ms
date: 2026-03-14
type: improvement
stage: beta
audience: [users]
summary: Search felt broken on large workspaces. It now returns in under 300 ms at any size.
tags: [search, indexing]
authors: [octocat]
pr:
  number: 128
  url: https://github.com/acme/app/pull/128
commit: 3f9c2ab
footprint:
  - { area: API, files: 6, additions: 412, deletions: 120 }
  - { area: App, files: 2, additions: 38, deletions: 11 }
visuals:
  - before: media/search-before.png
    after: media/search-after.png
    caption: Results for a 40k-document workspace
---

## Behavior change

…

## Why

…

## What changed

…
```

| Field       | Required | Notes                                                                                                                                                           |
| ----------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`     | yes      | Up to 160 characters                                                                                                                                            |
| `date`      | yes      | `YYYY-MM-DD`; the merge date for ingested PRs                                                                                                                   |
| `type`      | yes      | `feature` `fix` `improvement` `breaking` `deprecation` `security`                                                                                               |
| `stage`     | no       | `alpha` `beta` `ga`                                                                                                                                             |
| `audience`  | no       | Any of `users` `developers` `operators`. Overrides the audiences derived from the entry's areas                                                                 |
| `summary`   | yes      | One or two sentences on what behaves differently, up to 400 characters                                                                                          |
| `tags`      | no       | Lowercase letters, digits and dashes                                                                                                                            |
| `authors`   | no       | GitHub logins or names                                                                                                                                          |
| `pr`        | no       | `{ number, url, title? }`; one entry per PR. `title` is the PR title                                                                                            |
| `commit`    | no       | Merge commit sha                                                                                                                                                |
| `footprint` | no       | `[{ area, files, additions, deletions }]`                                                                                                                       |
| `visuals`   | no       | `[{ before, after, caption?, alt? }]`, `[{ src, caption?, alt? }]` or `[{ diagram, caption?, alt? }]`, where `diagram` is Mermaid source or `{ before, after }` |
| `draft`     | no       | Hidden unless built with `--drafts`                                                                                                                             |

Relative image paths resolve against the site root. Commit images under `changelog/media/` and reference them as `media/<file>`.

## For agents

Every build writes machine-readable copies of the shiplog next to the HTML. Links are absolute when `url` is set and root-relative otherwise.

| Path                    | What it holds                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `llms.txt`              | Index in the [llms.txt](https://llmstxt.org) format: what the site is, where the data is, every change |
| `llms-full.txt`         | Every change in full as one Markdown document                                                          |
| `entries/<slug>.md`     | One change as Markdown: summary, facts, visuals as image links or Mermaid, then the write-up           |
| `changelog.json`        | Every change as structured JSON, plus type, audience and subsystem counts                              |
| `changelog.schema.json` | JSON Schema (draft 2020-12) for `changelog.json`                                                       |

Each page links to these with `<link rel="alternate">`, and carries schema.org JSON-LD (`TechArticle` for a change, `CollectionPage` for the timeline). Entry pages also have a visible **View as Markdown** link.

An entry in `changelog.json`, with some fields left out:

```json
{
  "id": "2026-12-01-pr-307-session-tokens-rotate-on-sign-in",
  "url": "https://example.com/log/entries/2026-12-01-pr-307-session-tokens-rotate-on-sign-in/",
  "markdownUrl": "https://example.com/log/entries/2026-12-01-pr-307-session-tokens-rotate-on-sign-in.md",
  "title": "Session tokens rotate on every sign-in",
  "date": "2026-12-01",
  "type": "security",
  "summary": "Each sign-in now issues a fresh session token and revokes the previous one.",
  "audiences": ["developers", "operators"],
  "areas": ["API", "Database"],
  "tags": ["auth", "sessions"],
  "visuals": [{ "kind": "diagram-compare", "language": "mermaid", "before": "…", "after": "…" }]
}
```

`version` is bumped only for changes that would break a reader. New optional fields can appear at any time.

## Configuration

`shiplog.config.json` lives at the repository root. Every field is optional.

| Field                | Default                                       | Description                                                                                                                                                                                                    |
| -------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`              | `"Shiplog"`                                   | Site title                                                                                                                                                                                                     |
| `description`        | `"What behaves differently, and since when."` | Subtitle and feed description                                                                                                                                                                                  |
| `url`                | none                                          | Absolute site URL. Required for feeds; the action sets it from Pages                                                                                                                                           |
| `basePath`           | `"/"`                                         | Path prefix, such as `/my-repo/` for project Pages sites                                                                                                                                                       |
| `repo`               | none                                          | `owner/name`, used for PR lookups and links                                                                                                                                                                    |
| `entries`            | `"changelog"`                                 | Directory of entry files                                                                                                                                                                                       |
| `accent`             | `"#7553ff"`                                   | Accent color, `#rrggbb`                                                                                                                                                                                        |
| `pageSize`           | `25`                                          | Entries shown before "Show more"                                                                                                                                                                               |
| `areas`              | `[]`                                          | `[{ name, match: [globs], color?, audience? }]`. First match wins. `audience` lists who notices changes there (`users`, `developers`, `operators`). With no areas, the footprint groups by top-level directory |
| `ingest.labels`      | common labels                                 | Map of label to change type, such as `{ "bug": "fix" }`                                                                                                                                                        |
| `ingest.labelTags`   | common labels                                 | Map of label to tag, such as `{ "dependencies": "internal" }`                                                                                                                                                  |
| `ingest.skipLabels`  | `["skip-changelog", "no-changelog"]`          | Labels that keep a PR out of the changelog                                                                                                                                                                     |
| `ingest.skipBots`    | `true`                                        | Skip PRs authored by bots                                                                                                                                                                                      |
| `ingest.defaultType` | `"improvement"`                               | Type used when nothing else decides                                                                                                                                                                            |
| `diagrams.script`    | Mermaid 11 on jsDelivr                        | ES module URL or relative path that renders Mermaid diagrams                                                                                                                                                   |

```json
{
  "title": "Acme shiplog",
  "accent": "#3e63dd",
  "areas": [
    { "name": "Web", "match": ["apps/web/**"] },
    { "name": "API", "match": ["services/api/**"] },
    { "name": "Infra", "match": ["infra/**", ".github/**"], "color": "#8e4ec6" }
  ]
}
```

## CLI

```text
shiplog init [--gitlab] [--force]
shiplog new <title> [--type T] [--stage S] [--date YYYY-MM-DD]
shiplog draft (--pr <n> | --commit <sha> | --file pr.json --diff pr.diff) [--out entry.md] [--model M] [--budget 1] [--force]
shiplog ingest (--pr <n> | --commit <sha> | --file pr.json) [--draft entry.md] [--force] [--allow-unmerged]
shiplog backfill [--limit 30] [--base main]
shiplog preview (--pr <n> | --file pr.json) [--draft entry.md] [--strict] [--comment] [--format markdown|json]
shiplog build [--out site] [--base /] [--url https://...] [--drafts]
shiplog check
shiplog serve [--dir site] [--port 4321] [--base /]

Global: --root <dir>  --entries <dir>  --help  --version
Pull request commands: --repo owner/name  --host github|gitlab
```

| Command    | What it does                                                                                                                                                                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `init`     | Scaffolds config, CI files and the agent skill. `--gitlab` writes GitLab CI files instead of GitHub workflows                                                                                                                                                |
| `new`      | Creates a hand-written entry dated today                                                                                                                                                                                                                     |
| `draft`    | Has Claude Code (`claude`, or `$SHIPLOG_CLAUDE`) write the entry for a PR from the generate-shiplog skill and the diff, checks it and prints it or writes `--out`. Does nothing when the PR adds a `.shiplog/` file. `--budget` caps the spend in US dollars |
| `ingest`   | Turns one merged PR into an entry from its `.shiplog/` file, else the `--draft` file, else its title. `--file` takes the JSON of `gh pr view --json number,title,url,mergedAt,mergeCommit,author,labels,files`                                               |
| `backfill` | Ingests recent merged PRs, skipping ones that already have entries                                                                                                                                                                                           |
| `preview`  | Prints the entry a PR would produce. `--strict` exits 1 on warnings. `--comment` also posts it as one PR comment, updated on later runs                                                                                                                      |
| `build`    | Renders the site, entry pages, `feed.xml`, `feed.json` and `sitemap.xml`                                                                                                                                                                                     |
| `check`    | Validates config, every entry and every `.shiplog/` file, then renders the site in memory and checks every internal link, the JSON-LD and `changelog.json` against its schema; exits 1 with a list of problems                                               |
| `serve`    | Serves a built site locally                                                                                                                                                                                                                                  |

`--commit <sha>` finds the merged PR for a commit, so a pipeline on `main` can pass the commit it runs for. When the commit has no merged PR, `draft` and `ingest` do nothing and exit 0.

`draft`, `ingest`, `backfill` and `preview` read pull requests from GitHub, or from GitLab when `--host gitlab` is passed or `GITLAB_CI` is `true`.

- **GitHub:** they use the [GitHub CLI](https://cli.github.com). Locally that is your `gh auth login`; in Actions it is `GH_TOKEN`.
- **GitLab:** they call the GitLab API at `$CI_API_V4_URL`, or `$GITLAB_URL/api/v4` (default `https://gitlab.com`), with `$GITLAB_TOKEN`. `--repo` takes the project path, such as `group/subgroup/name`, and in CI it defaults to the current project.

## GitHub Action

```yaml
- uses: tatianajiselle/shiplog@v0
  with:
    command: publish
    pr: ''
    branch: shiplog
    strict: false
    anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
    working-directory: .
    deploy: pages
```

| Input               | Default          | Description                                                                     |
| ------------------- | ---------------- | ------------------------------------------------------------------------------- |
| `command`           | `publish`        | `publish` ingests and builds; `preview` writes the entry to the job summary     |
| `pr`                | resolved on push | PR number. On `push` events it is looked up from the pushed commit              |
| `branch`            | `shiplog`        | Branch storing `changelog/`. Set it to `main` to keep entries next to your code |
| `strict`            | `false`          | Preview only: fail when the entry has warnings                                  |
| `comment`           | `false`          | Preview only: also post the preview as one PR comment, updated on every run     |
| `anthropic-api-key` | empty            | Publish only: Claude writes the entry when the PR adds no `.shiplog/` file      |
| `token`             | `github.token`   | Token for the GitHub CLI                                                        |
| `working-directory` | `.`              | Where `shiplog.config.json` lives                                               |
| `deploy`            | `pages`          | `pages` builds for GitHub Pages; `none` only builds, for any other host         |
| `base-path`         | Pages path       | Path the site is served under. With `none` and empty, the config's `basePath`   |
| `url`               | Pages URL        | Absolute site URL for feeds, canonical links and agent files                    |

Outputs: `site`, the built site directory, and `entry`, the file written by this run.

With `comment: true`, the preview is posted as a single pull request comment that is edited in place on every push, so reviewers see what the shiplog will say without opening the job. The workflow needs `pull-requests: write`. Pull requests from forks get a read-only token, so for them the preview stays in the job summary. A failed comment only logs a warning; with `strict`, the check still fails on its own.

### Deploying somewhere other than Pages

With `deploy: none` the action writes the entry and builds the site, then hands the folder to your own deploy step. It needs only `contents: write` and `pull-requests: read`. [`templates/workflows/shiplog-build.yml`](templates/workflows/shiplog-build.yml) uploads the site as a build artifact; any host that deploys a folder works the same way:

```yaml
- id: shiplog
  uses: tatianajiselle/shiplog@v0
  with:
    deploy: none
    url: https://example.com/changelog/
    base-path: /changelog/

- run: npx wrangler pages deploy "${{ steps.shiplog.outputs.site }}" --project-name shiplog
  env:
    CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
```

## GitLab CI

```sh
npx github:tatianajiselle/shiplog init --gitlab
```

This writes `.gitlab/shiplog.yml` and includes it from `.gitlab-ci.yml`. If `.gitlab-ci.yml` already exists, `init` asks you to add the include yourself:

```yaml
include:
  - local: .gitlab/shiplog.yml
```

It adds two jobs:

| Job               | Runs on                      | What it does                                                                                                                                          |
| ----------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shiplog-preview` | Merge request pipelines      | Posts the would-be entry as one merge request comment and updates it on every push. Allowed to fail                                                   |
| `pages`           | Pushes to the default branch | Finds the merge request for the commit, has Claude write the entry if needed, pushes it to the `shiplog` branch, and deploys the site to GitLab Pages |

The jobs use the default `test` and `deploy` stages. Add these CI/CD variables under **Settings → CI/CD → Variables**:

| Variable                | Needed for        | Value                                                                                                                                   |
| ----------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GITLAB_TOKEN`          | `pages`           | Project access token, Developer role, `api` and `write_repository` scopes. Mark it masked and protected                                 |
| `ANTHROPIC_API_KEY`     | `pages`, optional | Claude writes the entry when the merge request adds no `.shiplog/` file. Mark it masked and protected                                   |
| `SHIPLOG_PREVIEW_TOKEN` | `shiplog-preview` | Project access token, Reporter role, `api` scope. Masked but not protected, because merge request pipelines run on unprotected branches |

The previews get their own token because a merge request pipeline can run changed CI code. That token can read the project and post comments, but it can't push. Leave it unset to skip previews.

The entry push uses `-o ci.skip`, so it doesn't start a pipeline on the `shiplog` branch. `SHIPLOG_BRANCH` and `SHIPLOG_VERSION` in the file change the branch and the shiplog version.

## Local development

```sh
git clone https://github.com/tatianajiselle/shiplog && cd shiplog
npm ci
npm run dev
npm run check
```

`npm run dev` builds the demo shiplog in `examples/` and serves it at http://localhost:4321. `npm run check` runs formatting, lint, type checks and tests, the same as CI.

`npm run bundle` writes the self-contained CLI that release tags ship in `dist-action/`, so the Action runs without installing or compiling anything.

## FAQ

**My `main` branch is protected. Will the action fail to push?**
No. Entries go to the `shiplog` branch by default, which the action creates as an orphan branch on first run. Point `branch` at `main` only if the workflow is allowed to push there.

**Screenshots from a private repository don't render on the site.**
Images pasted into PRs are hosted at `github.com/user-attachments/...`. For private repositories they need a signed-in GitHub session, so they won't load on a public site. Commit images under `changelog/media/` on the entries branch and reference them as `media/<file>` instead.

**Can I edit an entry after it's published?**
Yes. Edit the Markdown on the `shiplog` branch and re-run the workflow. `shiplog ingest --force` regenerates an entry from its PR.

**How do I add history from before I installed shiplog?**
Run `shiplog backfill --limit 100` locally, review the generated files, and commit them to the entries branch.

**Does it work outside GitHub Pages?**
Yes. `shiplog build` writes plain static files. Pass `--base` and `--url` for wherever you host them.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/architecture.md](docs/architecture.md). Security issues: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The bundled fonts, Bricolage Grotesque, Rubik and IBM Plex Mono, are under the SIL Open Font License 1.1. Their licenses ship next to them in `assets/fonts/`.
