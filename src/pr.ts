import picomatch from 'picomatch';
import { z } from 'zod';
import type { AreaConfig, Config } from './config.js';
import { describeIssues, ShiplogError } from './errors.js';
import { toPlainText, truncate } from './markdown-parts.js';
import { frontmatterSchema } from './schema.js';
import type { ChangeType, FootprintArea, Frontmatter } from './schema.js';
import { entryFilename, slugify } from './slug.js';
import { isSourceFile } from './source.js';
import type { EntrySource } from './source.js';

export const GH_PR_FIELDS = [
  'number',
  'title',
  'url',
  'mergedAt',
  'mergeCommit',
  'author',
  'labels',
  'files',
] as const;

export const ghPullRequestSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  url: z.url(),
  mergedAt: z.string().nullish(),
  mergeCommit: z.object({ oid: z.string() }).nullish(),
  author: z.object({ login: z.string(), is_bot: z.boolean().optional() }).nullish(),
  labels: z.array(z.object({ name: z.string() })).default([]),
  files: z
    .array(
      z.object({
        path: z.string(),
        additions: z.number().int().nonnegative(),
        deletions: z.number().int().nonnegative(),
      }),
    )
    .default([]),
});

export type GhPullRequest = z.output<typeof ghPullRequestSchema>;

export function parsePullRequest(input: unknown, source = 'pull request'): GhPullRequest {
  const result = ghPullRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ShiplogError(`${source}: unexpected pull request JSON`, describeIssues(result.error));
  }
  return result.data;
}

export const TITLE_ONLY_WARNING =
  'No .shiplog/ file in this pull request and no Claude draft, so the entry uses the pull request title.';

const CONVENTIONAL = /^\s*([a-zA-Z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;

export const INTERNAL_TAG = 'internal';
export const PERFORMANCE_TAG = 'performance';

interface Trait {
  readonly type?: ChangeType;
  readonly tag?: string;
}

const INTERNAL: Trait = { tag: INTERNAL_TAG };

const PREFIX_TRAITS: Record<string, Trait> = {
  feat: { type: 'feature' },
  feature: { type: 'feature' },
  fix: { type: 'fix' },
  bugfix: { type: 'fix' },
  hotfix: { type: 'fix' },
  perf: { type: 'improvement', tag: PERFORMANCE_TAG },
  security: { type: 'security' },
  sec: { type: 'security' },
  deprecate: { type: 'deprecation' },
  refactor: INTERNAL,
  chore: INTERNAL,
  ci: INTERNAL,
  build: INTERNAL,
  test: INTERNAL,
  tests: INTERNAL,
  docs: INTERNAL,
  style: INTERNAL,
  deps: INTERNAL,
};

export interface ParsedTitle {
  readonly title: string;
  readonly prefixType?: ChangeType;
  readonly prefixTag?: string;
  readonly scope?: string;
  readonly breaking: boolean;
}

export function parseTitle(raw: string): ParsedTitle {
  const match = CONVENTIONAL.exec(raw);
  const prefix = match?.[1]?.toLowerCase();
  const known = prefix ? PREFIX_TRAITS[prefix] : undefined;
  if (!match || !known) {
    return { title: tidyTitle(raw), breaking: false };
  }
  const scope = match[2] ? slugify(match[2]) : undefined;
  return {
    title: tidyTitle(match[4] ?? raw),
    ...(known.type ? { prefixType: known.type } : {}),
    ...(known.tag ? { prefixTag: known.tag } : {}),
    ...(scope ? { scope } : {}),
    breaking: match[3] === '!',
  };
}

function tidyTitle(raw: string): string {
  const text = toPlainText(raw)
    .replace(/\s*\(#\d+\)\s*$/, '')
    .replace(/[.\s]+$/, '');
  return truncate(text.charAt(0).toUpperCase() + text.slice(1), 160);
}

const VERB_TRAITS: ReadonlyArray<readonly [RegExp, Trait]> = [
  [/^(fix|fixes|fixed|repair|repairs|correct|corrects|resolve|resolves)\b/i, { type: 'fix' }],
  [
    /^(add|adds|added|introduce|introduces|support|supports|enable|enables|launch|launches)\b/i,
    { type: 'feature' },
  ],
  [
    /^(speed up|speeds up|faster|optimi[sz]e|optimi[sz]es)\b/i,
    { type: 'improvement', tag: PERFORMANCE_TAG },
  ],
  [/^(deprecate|deprecates)\b/i, { type: 'deprecation' }],
];

function verbTrait(title: string): Trait | undefined {
  const subject = title.replace(/^[\w ./-]{1,30}:\s+/, '');
  return VERB_TRAITS.find(([pattern]) => pattern.test(subject))?.[1];
}

export function typeFromVerb(title: string): ChangeType | undefined {
  return verbTrait(title)?.type;
}

const INTERNAL_FILES = picomatch(
  [
    '**/*.md',
    'docs/**',
    '**/test/**',
    '**/tests/**',
    '**/e2e/**',
    '**/__tests__/**',
    '**/*.test.*',
    '**/*.spec.*',
    '**/*_test.*',
    '**/test_*.py',
    '.github/**',
    'LICENSE*',
  ],
  { dot: true },
);

export function isInternalOnly(files: ReadonlyArray<{ path: string }>): boolean {
  return files.length > 0 && files.every((file) => INTERNAL_FILES(file.path));
}

const TYPE_PRIORITY: ReadonlyArray<ChangeType> = [
  'breaking',
  'security',
  'deprecation',
  'feature',
  'fix',
  'improvement',
];

export function tagsFromLabels(
  labels: ReadonlyArray<string>,
  mapping: Readonly<Record<string, string>>,
): Array<string> {
  const lookup = new Map(Object.entries(mapping).map(([k, v]) => [k.toLowerCase(), v]));
  return labels.flatMap(
    (label) => lookup.get(label.toLowerCase().replace(/^(type|kind)\s*[:/]\s*/, '')) ?? [],
  );
}

export function typeFromLabels(
  labels: ReadonlyArray<string>,
  mapping: Readonly<Record<string, ChangeType>>,
): ChangeType | undefined {
  const lookup = new Map(Object.entries(mapping).map(([k, v]) => [k.toLowerCase(), v]));
  const found = new Set(
    labels.flatMap(
      (label) => lookup.get(label.toLowerCase().replace(/^(type|kind)\s*[:/]\s*/, '')) ?? [],
    ),
  );
  return TYPE_PRIORITY.find((type) => found.has(type));
}

export const OTHER_AREA = 'Other';
const MAX_AREAS = 8;

export function computeFootprint(
  files: ReadonlyArray<{ path: string; additions: number; deletions: number }>,
  areas: ReadonlyArray<Pick<AreaConfig, 'name' | 'match'>>,
): Array<FootprintArea> {
  const matchers = areas.map((area) => ({
    name: area.name,
    test: picomatch(area.match, { dot: true }),
  }));
  const totals = new Map<string, FootprintArea>();

  for (const file of files) {
    const name =
      matchers.length > 0
        ? (matchers.find((matcher) => matcher.test(file.path))?.name ?? OTHER_AREA)
        : topLevel(file.path);
    const current = totals.get(name) ?? { area: name, files: 0, additions: 0, deletions: 0 };
    totals.set(name, {
      area: name,
      files: current.files + 1,
      additions: current.additions + file.additions,
      deletions: current.deletions + file.deletions,
    });
  }

  const sorted = [...totals.values()].sort(
    (a, b) =>
      b.additions + b.deletions - (a.additions + a.deletions) ||
      b.files - a.files ||
      a.area.localeCompare(b.area),
  );
  if (sorted.length <= MAX_AREAS) {
    return sorted;
  }

  const kept = sorted.filter((area) => area.area !== OTHER_AREA).slice(0, MAX_AREAS - 1);
  const keptNames = new Set(kept.map((area) => area.area));
  const rest = sorted.filter((area) => !keptNames.has(area.area));
  return [
    ...kept,
    rest.reduce<FootprintArea>(
      (sum, area) => ({
        area: OTHER_AREA,
        files: sum.files + area.files,
        additions: sum.additions + area.additions,
        deletions: sum.deletions + area.deletions,
      }),
      { area: OTHER_AREA, files: 0, additions: 0, deletions: 0 },
    ),
  ];
}

function topLevel(filePath: string): string {
  const parts = filePath.split('/');
  return parts.length > 1 && parts[0] ? parts[0] : 'root';
}

export interface DraftEntry {
  readonly filename: string;
  readonly data: Frontmatter;
  readonly body: string;
  readonly warnings: ReadonlyArray<string>;
}

export type Conversion =
  | { readonly kind: 'entry'; readonly entry: DraftEntry }
  | { readonly kind: 'skip'; readonly reason: string };

export interface ConvertOptions {
  readonly allowUnmerged?: boolean;
  readonly today?: string;
  readonly source?: EntrySource;
}

export function pullRequestToEntry(
  pr: GhPullRequest,
  config: Config,
  options: ConvertOptions = {},
): Conversion {
  const labels = pr.labels.map((label) => label.name);
  const skipLabels = new Set(config.ingest.skipLabels.map((label) => label.toLowerCase()));
  const skipLabel = labels.find((label) => skipLabels.has(label.toLowerCase()));
  if (skipLabel) {
    return { kind: 'skip', reason: `labelled "${skipLabel}"` };
  }
  if (config.ingest.skipBots && pr.author?.is_bot) {
    return { kind: 'skip', reason: `authored by bot ${pr.author.login}` };
  }
  if (!pr.mergedAt && !options.allowUnmerged) {
    throw new ShiplogError(`PR #${pr.number} is not merged`, [
      'pass --allow-unmerged to preview an open pull request',
    ]);
  }

  const written =
    options.source && options.source.kind !== 'title' ? options.source.entry : undefined;
  if (written?.skip) {
    return { kind: 'skip', reason: 'the entry says skip' };
  }
  const header = written?.header;
  const warnings: Array<string> = header ? [] : [TITLE_ONLY_WARNING];

  const files = pr.files.filter((file) => !isSourceFile(file.path));
  const parsedTitle = parseTitle(pr.title);
  const labelType = typeFromLabels(labels, config.ingest.labels);
  const verb = verbTrait(parsedTitle.title);
  const internal = parsedTitle.prefixTag === INTERNAL_TAG || isInternalOnly(files);
  const derivedTags = [
    ...tagsFromLabels(labels, config.ingest.labelTags),
    ...(parsedTitle.prefixTag ? [parsedTitle.prefixTag] : []),
    ...(internal ? [INTERNAL_TAG] : []),
  ];
  const type =
    header?.type ??
    (parsedTitle.breaking ? 'breaking' : undefined) ??
    labelType ??
    parsedTitle.prefixType ??
    (internal ? 'improvement' : undefined) ??
    verb?.type;
  if (type === verb?.type && verb?.tag) {
    derivedTags.push(verb.tag);
  }
  if (!type) {
    warnings.push(
      `No change type found, so it defaults to "${config.ingest.defaultType}". Set type in the entry header, add a label, or use a conventional title such as "feat: ...".`,
    );
  }

  const title = header?.title ?? parsedTitle.title;
  const tags = [
    ...new Set([
      ...(header?.tags ?? []),
      ...(parsedTitle.scope ? [parsedTitle.scope] : []),
      ...derivedTags,
    ]),
  ]
    .filter((tag) => /^[a-z0-9][a-z0-9-]{0,39}$/.test(tag))
    .slice(0, 8);
  const author = pr.author?.login.replace(/^app\//, '');
  const date = (pr.mergedAt ?? options.today ?? new Date().toISOString()).slice(0, 10);

  const candidate = {
    title,
    date,
    type: type ?? config.ingest.defaultType,
    ...(header?.stage ? { stage: header.stage } : {}),
    ...(header?.audience ? { audience: [...new Set(header.audience)] } : {}),
    summary: header?.summary ?? parsedTitle.title,
    tags,
    authors: author ? [author] : [],
    pr: { number: pr.number, url: pr.url, title: truncate(parsedTitle.title, 200) },
    ...(pr.mergeCommit?.oid ? { commit: pr.mergeCommit.oid.slice(0, 12) } : {}),
    footprint: computeFootprint(files, config.areas),
    visuals: written ? [...written.visuals] : [],
  };

  const result = frontmatterSchema.safeParse(candidate);
  if (!result.success) {
    throw new ShiplogError(
      `PR #${pr.number} produced an invalid entry`,
      describeIssues(result.error),
    );
  }

  return {
    kind: 'entry',
    entry: {
      filename: entryFilename(date, title, pr.number),
      data: result.data,
      body: written?.body ?? '',
      warnings,
    },
  };
}

export function toSerializable(data: Frontmatter): Record<string, unknown> {
  const { draft, ...rest } = data;
  return draft ? { ...rest, draft } : rest;
}
