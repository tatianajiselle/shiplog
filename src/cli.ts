#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { ParseArgsConfig } from 'node:util';
import { buildSite, listMedia, renderProject, resolveEntriesDir, SITE_ASSETS } from './build.js';
import { loadConfig } from './config.js';
import type { Config } from './config.js';
import { loadEntries } from './entries.js';
import { ShiplogError } from './errors.js';
import { claudeRunner, draftEntry, loadSkill } from './draft.js';
import { selectHost } from './host.js';
import type { Host } from './host.js';
import { ingestPullRequest, renderEntryFile } from './ingest.js';
import { parsePullRequest, pullRequestToEntry, toSerializable } from './pr.js';
import { checkSourceFiles, isSourceFile, resolveSource, SOURCE_DIR } from './source.js';
import type { EntrySource } from './source.js';
import type { GhPullRequest } from './pr.js';
import { pullRequestRef } from './schema.js';
import { createEntry, init } from './scaffold.js';
import { serve } from './serve.js';
import { verifySite } from './verify-site.js';
import { VERSION } from './version.js';

const HELP = `shiplog ${VERSION}
Turn merged pull requests into a shiplog: what behaves differently, and since when.

Usage
  shiplog <command> [options]

Commands
  init                 Scaffold config, workflows and the agent skill
  new <title>          Create an entry by hand
  draft                Have Claude write the entry for a pull request
  ingest               Record a merged pull request as an entry
  backfill             Record recently merged pull requests
  preview              Show the entry a pull request would produce
  build                Render the static site
  check                Validate config and entries, then render the site and check links
  serve                Preview a built site locally

Global options
  --root <dir>         Project root containing shiplog.config.json (default: .)
  --entries <dir>      Entries directory (default: from config)
  -h, --help           Show help
  -v, --version        Show version

Run "shiplog <command> --help" for command options.
`;

const HOST_HELP = `
  --host github|gitlab picks where pull requests are read from. The default
  is gitlab when GITLAB_CI is true, else github. GitHub uses the gh CLI.
  GitLab reads merge requests from $CI_API_V4_URL (or $GITLAB_URL, default
  https://gitlab.com) with $GITLAB_TOKEN, and --repo takes group/name.`;

const COMMAND_HELP: Record<string, string> = {
  init: `shiplog init [--gitlab] [--force]
  Writes shiplog.config.json, the CI files, the generate-shiplog skill and
  changelog/media/. The CI files are .github/workflows/shiplog.yml and
  shiplog-preview.yml, or .gitlab-ci.yml with --gitlab. Existing files are
  kept unless --force is given.`,
  new: `shiplog new <title> [--type <type>] [--stage <stage>] [--date YYYY-MM-DD]`,
  draft: `shiplog draft (--pr <number> | --commit <sha> | --file pr.json --diff pr.diff) [--repo owner/name] [--host github|gitlab] [--out entry.md] [--model <model>] [--budget 1] [--force]
  Runs Claude Code (claude, or $SHIPLOG_CLAUDE) with the generate-shiplog
  skill and the pull request diff, checks the entry and prints it or writes
  it to --out. Does nothing when the pull request adds a .shiplog/ file,
  unless --force is given. Pass the result to ingest or preview with --draft.
  --commit finds the merged pull request for a commit and does nothing when
  there is none.${HOST_HELP}`,
  ingest: `shiplog ingest (--pr <number> | --commit <sha> | --file pr.json) [--repo owner/name] [--host github|gitlab] [--draft entry.md] [--force] [--allow-unmerged]
  The entry comes from a .shiplog/*.md file the pull request adds, else the
  --draft file, else the pull request title.
  --commit finds the merged pull request for a commit and does nothing when
  there is none.
  --file takes the JSON printed by
  gh pr view <n> --json number,title,url,mergedAt,mergeCommit,author,labels,files${HOST_HELP}`,
  backfill: `shiplog backfill [--limit 30] [--base main] [--repo owner/name] [--host github|gitlab]${HOST_HELP}`,
  preview: `shiplog preview (--pr <number> | --file pr.json) [--repo owner/name] [--host github|gitlab] [--draft entry.md] [--strict] [--comment] [--format markdown|json]
  --strict exits with status 1 when the entry has warnings.
  --comment also posts the preview as one comment on the pull request, and
  updates that comment on later runs. A failed post only warns.${HOST_HELP}`,
  build: `shiplog build [--out site] [--base /] [--url https://example.com/shiplog] [--drafts]`,
  check: `shiplog check [--drafts]`,
  serve: `shiplog serve [--dir site] [--port 4321] [--base /]`,
};

const GLOBAL_OPTIONS = {
  root: { type: 'string', default: '.' },
  entries: { type: 'string' },
  help: { type: 'boolean', short: 'h', default: false },
} as const satisfies ParseArgsConfig['options'];

const COMMAND_OPTIONS = {
  init: { force: { type: 'boolean', default: false }, gitlab: { type: 'boolean', default: false } },
  new: {
    type: { type: 'string' },
    stage: { type: 'string' },
    date: { type: 'string' },
  },
  draft: {
    pr: { type: 'string' },
    commit: { type: 'string' },
    host: { type: 'string' },
    repo: { type: 'string' },
    file: { type: 'string' },
    diff: { type: 'string' },
    out: { type: 'string' },
    model: { type: 'string' },
    budget: { type: 'string', default: '1' },
    force: { type: 'boolean', default: false },
  },
  ingest: {
    pr: { type: 'string' },
    commit: { type: 'string' },
    host: { type: 'string' },
    repo: { type: 'string' },
    file: { type: 'string' },
    draft: { type: 'string' },
    force: { type: 'boolean', default: false },
    'allow-unmerged': { type: 'boolean', default: false },
  },
  backfill: {
    limit: { type: 'string', default: '30' },
    base: { type: 'string', default: 'main' },
    repo: { type: 'string' },
    host: { type: 'string' },
  },
  preview: {
    pr: { type: 'string' },
    host: { type: 'string' },
    repo: { type: 'string' },
    file: { type: 'string' },
    draft: { type: 'string' },
    strict: { type: 'boolean', default: false },
    comment: { type: 'boolean', default: false },
    format: { type: 'string', default: 'markdown' },
  },
  build: {
    out: { type: 'string', default: 'site' },
    base: { type: 'string' },
    url: { type: 'string' },
    drafts: { type: 'boolean', default: false },
  },
  check: { drafts: { type: 'boolean', default: false } },
  serve: {
    dir: { type: 'string', default: 'site' },
    port: { type: 'string', default: '4321' },
    base: { type: 'string', default: '/' },
  },
} as const satisfies Record<string, ParseArgsConfig['options']>;

type Command = keyof typeof COMMAND_OPTIONS;

function isCommand(value: string | undefined): value is Command {
  return value !== undefined && Object.hasOwn(COMMAND_OPTIONS, value);
}

class UsageError extends ShiplogError {}

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (text: string) =>
  useColor ? `\u001b[${code}m${text}\u001b[0m` : text;
const green = paint(32);
const yellow = paint(33);
const red = paint(31);
const dim = paint(2);

function parsePositiveInt(value: string | undefined, flag: string): number {
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed <= 0) {
    throw new UsageError(`${flag} must be a positive integer`);
  }
  return parsed;
}

async function context(values: { root?: string; entries?: string }) {
  const root = path.resolve(values.root ?? '.');
  const { config } = await loadConfig(root);
  return { root, config, entriesDir: resolveEntriesDir(root, config, values.entries) };
}

function hostFactory(
  values: { host?: string | undefined; repo?: string | undefined },
  config: Config,
): () => Host {
  let host: Host | undefined;
  return () => {
    host ??= selectHost({ host: values.host, repo: values.repo ?? config.repo });
    return host;
  };
}

async function readPullRequest(
  values: {
    pr?: string | undefined;
    file?: string | undefined;
    commit?: string | undefined;
  },
  host: () => Host,
): Promise<GhPullRequest | undefined> {
  const given = [values.pr, values.file, values.commit].filter(Boolean).length;
  if (given > 1) {
    throw new UsageError('use only one of --pr, --commit and --file');
  }
  if (values.commit) {
    if (!/^[0-9a-f]{7,64}$/i.test(values.commit)) {
      throw new UsageError('--commit must be a commit SHA');
    }
    const number = await host().findForCommit(values.commit);
    return number === undefined ? undefined : host().pullRequest(number);
  }
  if (values.file) {
    const text = values.file === '-' ? await readStdin() : await readFile(values.file, 'utf8');
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw new ShiplogError(`${values.file}: invalid JSON`, [
        error instanceof Error ? error.message : String(error),
      ]);
    }
    return parsePullRequest(json, values.file);
  }
  if (values.pr) {
    return host().pullRequest(parsePositiveInt(values.pr, '--pr'));
  }
  throw new UsageError('pass --pr <number>, --commit <sha> or --file <pr.json>');
}

function noPullRequest(commit: string | undefined): number {
  process.stdout.write(
    `${dim('skipped')} no merged pull request for commit ${commit ?? ''}, so there is nothing to do\n`,
  );
  return 0;
}

async function readSource(
  pr: GhPullRequest,
  root: string,
  draftFile: string | undefined,
): Promise<EntrySource> {
  const draft = draftFile ? await readFile(draftFile, 'utf8') : undefined;
  return resolveSource(pr, root, draft);
}

function describeSource(source: EntrySource): string {
  if (source.kind === 'file') {
    return source.path;
  }
  return source.kind === 'draft' ? 'the Claude draft' : 'the pull request title';
}

async function readStdin(): Promise<string> {
  const chunks: Array<Buffer> = [];
  for await (const chunk of process.stdin) {
    const data: unknown = chunk;
    chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function previewMarkdown(
  pr: GhPullRequest,
  config: Config,
  source: EntrySource,
): { text: string; warnings: number } {
  const conversion = pullRequestToEntry(pr, config, { allowUnmerged: true, source });
  if (conversion.kind === 'skip') {
    return {
      text: `### Shiplog preview\n\nThis pull request will not appear in the shiplog: ${conversion.reason}.\n`,
      warnings: 0,
    };
  }
  const { entry } = conversion;
  const lines = ['### Shiplog preview', ''];
  for (const warning of entry.warnings) {
    lines.push(`> [!WARNING]\n> ${warning}`, '');
  }
  lines.push(
    `**${entry.data.title}** · \`${entry.data.type}\`${entry.data.stage ? ` · \`${entry.data.stage}\`` : ''}`,
    '',
    entry.data.summary,
    '',
  );
  if (entry.data.footprint.length > 0) {
    lines.push('| Area | Files | + | − |', '| --- | ---: | ---: | ---: |');
    for (const area of entry.data.footprint) {
      lines.push(`| ${area.area} | ${area.files} | ${area.additions} | ${area.deletions} |`);
    }
    lines.push('');
  }
  if (entry.data.visuals.length > 0) {
    lines.push(`${entry.data.visuals.length} visual(s) attached.`, '');
  }
  lines.push(
    '<details><summary>Entry file</summary>',
    '',
    '````md',
    renderEntryFile(entry).trimEnd(),
    '````',
    '',
    '</details>',
    '',
  );
  return { text: lines.join('\n'), warnings: entry.warnings.length };
}

async function run(argv: ReadonlyArray<string>): Promise<number> {
  const [first, ...rest] = argv;
  if (first === '--version' || first === '-v') {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (first === undefined || first === '--help' || first === '-h' || first === 'help') {
    process.stdout.write(HELP);
    return 0;
  }
  if (!isCommand(first)) {
    throw new UsageError(`Unknown command "${first}"`, ['run shiplog --help']);
  }

  const parsed = parseArgs({
    args: [...rest],
    options: { ...GLOBAL_OPTIONS, ...COMMAND_OPTIONS[first] },
    allowPositionals: first === 'new',
    strict: true,
  });
  const values: Record<string, string | boolean | undefined> = {};
  for (const [key, value] of Object.entries(parsed.values)) {
    if (typeof value === 'string' || typeof value === 'boolean') {
      values[key] = value;
    }
  }
  const { positionals } = parsed;

  if (values.help) {
    process.stdout.write(`${COMMAND_HELP[first] ?? HELP}\n`);
    return 0;
  }

  const str = (key: string) => (typeof values[key] === 'string' ? values[key] : undefined);
  const bool = (key: string) => values[key] === true;
  const globals = {
    root: str('root') ?? '.',
    ...(str('entries') ? { entries: str('entries') ?? '' } : {}),
  };

  switch (first) {
    case 'init': {
      const gitlab = bool('gitlab');
      const results = await init(path.resolve(globals.root), {
        force: bool('force'),
        ci: gitlab ? 'gitlab' : 'github',
      });
      for (const result of results) {
        const mark =
          result.status === 'exists' ? dim('exists     ') : green(result.status.padEnd(11));
        process.stdout.write(
          `${mark} ${result.file}${result.note ? ` ${yellow(result.note)}` : ''}\n`,
        );
      }
      process.stdout.write(
        gitlab
          ? `\nNext: add a masked GITLAB_TOKEN CI/CD variable (project access token, Developer role, api and write_repository scopes), then merge a merge request.\n`
          : `\nNext: enable GitHub Pages with "GitHub Actions" as the source, then merge a pull request.\n`,
      );
      return 0;
    }
    case 'new': {
      const title = positionals.join(' ').trim();
      if (!title) {
        throw new UsageError('shiplog new needs a title', [COMMAND_HELP.new ?? '']);
      }
      const { entriesDir } = await context(globals);
      const file = await createEntry({
        dir: entriesDir,
        title,
        type: str('type'),
        stage: str('stage'),
        date: str('date'),
      });
      process.stdout.write(`${green('created')} ${path.relative(process.cwd(), file)}\n`);
      return 0;
    }
    case 'draft': {
      const { root, config } = await context(globals);
      const diffFile = str('diff');
      if (!str('pr') && !str('commit') && !diffFile) {
        throw new UsageError('pass --pr <number>, --commit <sha>, or --file with --diff');
      }
      const host = hostFactory({ host: str('host'), repo: str('repo') }, config);
      const pr = await readPullRequest(
        { pr: str('pr'), file: str('file'), commit: str('commit') },
        host,
      );
      if (!pr) {
        return noPullRequest(str('commit'));
      }
      const ref = pullRequestRef(pr);
      const existing = pr.files.find((file) => isSourceFile(file.path));
      if (existing && !bool('force')) {
        process.stderr.write(
          `${dim('skipped')} ${ref} adds ${existing.path}, so there is nothing to draft\n`,
        );
        return 0;
      }
      const diff = diffFile ? await readFile(diffFile, 'utf8') : await host().diff(pr.number);
      const text = await draftEntry({
        pr,
        diff,
        skill: await loadSkill(root),
        run: claudeRunner({
          command: process.env.SHIPLOG_CLAUDE,
          model: str('model'),
          budget: str('budget'),
          cwd: root,
        }),
      });
      const out = str('out');
      if (!out) {
        process.stdout.write(text);
        return 0;
      }
      await mkdir(path.dirname(path.resolve(out)), { recursive: true });
      await writeFile(out, text, 'utf8');
      process.stdout.write(`${green('wrote')} ${out} ${dim(`for ${ref}`)}\n`);
      return 0;
    }
    case 'ingest': {
      const { root, config, entriesDir } = await context(globals);
      const pr = await readPullRequest(
        { pr: str('pr'), file: str('file'), commit: str('commit') },
        hostFactory({ host: str('host'), repo: str('repo') }, config),
      );
      if (!pr) {
        return noPullRequest(str('commit'));
      }
      const source = await readSource(pr, root, str('draft'));
      const result = await ingestPullRequest(pr, config, entriesDir, {
        force: bool('force'),
        allowUnmerged: bool('allow-unmerged'),
        source,
      });
      if (result.status === 'skipped') {
        process.stdout.write(`${dim('skipped')} ${pullRequestRef(pr)}: ${result.reason}\n`);
        return 0;
      }
      process.stdout.write(
        `${green(result.status)} ${path.relative(process.cwd(), result.file)} ${dim(`from ${describeSource(source)}`)}\n`,
      );
      for (const warning of result.entry.warnings) {
        process.stderr.write(`${yellow('warning')} ${warning}\n`);
      }
      if (process.env.GITHUB_OUTPUT) {
        const { appendFile } = await import('node:fs/promises');
        await appendFile(process.env.GITHUB_OUTPUT, `entry=${result.file}\n`);
      }
      return 0;
    }
    case 'backfill': {
      const { root, config, entriesDir } = await context(globals);
      const host = hostFactory({ host: str('host'), repo: str('repo') }, config)();
      const numbers = await host.listMerged({
        limit: parsePositiveInt(str('limit'), '--limit'),
        base: str('base') ?? 'main',
      });
      const pulls = await mapLimit(numbers, 4, (number) => host.pullRequest(number));
      const counts = { created: 0, updated: 0, skipped: 0 };
      for (const pull of pulls) {
        const result = await ingestPullRequest(pull, config, entriesDir, {
          source: await readSource(pull, root, undefined),
        });
        counts[result.status]++;
        const label = result.status === 'skipped' ? dim('skipped') : green(result.status);
        const detail =
          result.status === 'skipped' ? result.reason : path.relative(process.cwd(), result.file);
        process.stdout.write(`${label} ${pullRequestRef(pull)} ${dim(detail)}\n`);
      }
      process.stdout.write(`\n${counts.created} created, ${counts.skipped} skipped\n`);
      return 0;
    }
    case 'preview': {
      const { root, config } = await context(globals);
      const host = hostFactory({ host: str('host'), repo: str('repo') }, config);
      const pr = await readPullRequest({ pr: str('pr'), file: str('file') }, host);
      if (!pr) {
        throw new UsageError('pass --pr <number> or --file <pr.json>');
      }
      const source = await readSource(pr, root, str('draft'));
      const format = str('format');
      if (bool('comment') && format !== 'markdown') {
        throw new UsageError('--comment needs --format markdown');
      }
      if (format === 'json') {
        const conversion = pullRequestToEntry(pr, config, { allowUnmerged: true, source });
        const payload =
          conversion.kind === 'skip'
            ? conversion
            : {
                kind: 'entry',
                filename: conversion.entry.filename,
                data: toSerializable(conversion.entry.data),
                body: conversion.entry.body,
                warnings: conversion.entry.warnings,
              };
        process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return bool('strict') && conversion.kind === 'entry' && conversion.entry.warnings.length > 0
          ? 1
          : 0;
      }
      if (format !== 'markdown') {
        throw new UsageError('--format must be markdown or json');
      }
      const { text, warnings } = previewMarkdown(pr, config, source);
      process.stdout.write(text);
      if (bool('comment')) {
        await postPreview(host, pr, text);
      }
      return bool('strict') && warnings > 0 ? 1 : 0;
    }
    case 'build': {
      const started = performance.now();
      const result = await buildSite({
        root: globals.root,
        out: str('out') ?? 'site',
        entries: globals.entries,
        base: str('base'),
        url: str('url'),
        drafts: bool('drafts'),
      });
      const ms = Math.round(performance.now() - started);
      process.stdout.write(
        `${green('built')} ${result.entries} entries → ${path.relative(process.cwd(), result.out) || '.'} ${dim(`(${result.files} files, base ${result.base}, ${ms} ms)`)}\n`,
      );
      if (!result.feeds) {
        process.stdout.write(
          dim('feeds skipped: set "url" in shiplog.config.json or pass --url\n'),
        );
      }
      return 0;
    }
    case 'check': {
      const { root, entriesDir } = await context(globals);
      const entries = await loadEntries(entriesDir, { includeDrafts: true });
      process.stdout.write(`${green('ok')} config and ${entries.length} entries are valid\n`);
      const sourceProblems = await checkSourceFiles(root);
      if (sourceProblems.length > 0) {
        throw new ShiplogError(`Problems in ${SOURCE_DIR}/ files`, sourceProblems);
      }
      const site = await renderProject({
        root,
        entries: globals.entries,
        drafts: bool('drafts'),
        assets: { css: '', js: '' },
      });
      const problems = verifySite(site.files, {
        base: site.base,
        url: site.url,
        extraPaths: [...SITE_ASSETS, ...(await listMedia(entriesDir))],
      });
      if (problems.length > 0) {
        throw new ShiplogError(
          `The rendered site has ${problems.length === 1 ? '1 problem' : `${String(problems.length)} problems`}`,
          problems,
        );
      }
      process.stdout.write(
        `${green('ok')} site renders ${site.files.length} files with no broken links\n`,
      );
      return 0;
    }
    case 'serve': {
      const base = str('base') ?? '/';
      const port = parsePositiveInt(str('port'), '--port');
      await serve({ dir: str('dir') ?? 'site', port, base });
      process.stdout.write(
        `${green('serving')} http://localhost:${port}${base === '/' ? '/' : `/${base.replaceAll(/^\/+|\/+$/g, '')}/`}\n`,
      );
      return 0;
    }
  }
}

async function postPreview(host: () => Host, pr: GhPullRequest, text: string): Promise<void> {
  const ref = pullRequestRef(pr);
  try {
    const result = await host().comment(pr.number, `## Shiplog preview for ${ref}\n\n${text}`);
    process.stderr.write(`${green(result)} the preview comment on ${ref}\n`);
  } catch (error) {
    const reason = error instanceof ShiplogError ? error.format() : String(error);
    process.stderr.write(`${yellow('warning')} could not comment on ${ref}: ${reason}\n`);
  }
}

async function mapLimit<T, R>(
  items: ReadonlyArray<T>,
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<Array<R>> {
  const results = new Array<R>(items.length);
  const queue = items.entries();
  const worker = async () => {
    for (const [index, item] of queue) {
      results[index] = await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function report(error: unknown): number {
  if (error instanceof ShiplogError) {
    process.stderr.write(`${red('error')} ${error.format()}\n`);
    return error instanceof UsageError ? 2 : 1;
  }
  if (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    error.code.startsWith('ERR_PARSE_ARGS')
  ) {
    process.stderr.write(`${red('error')} ${error.message}\n`);
    return 2;
  }
  process.stderr.write(
    `${red('error')} ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  return 1;
}

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error: unknown) {
  process.exitCode = report(error);
}
