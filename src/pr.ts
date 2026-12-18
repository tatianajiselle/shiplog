import picomatch from 'picomatch';
import { z } from 'zod';
import type { AreaConfig, Config } from './config.js';
import { describeIssues, ShiplogError } from './errors.js';
import {
  firstParagraph,
  splitFirstParagraph,
  htmlImagesToMarkdown,
  splitSections,
  stripComments,
  toPlainText,
  truncate,
} from './markdown-parts.js';
import type { Section } from './markdown-parts.js';
import {
  AUDIENCE_LABELS,
  AUDIENCES,
  CHANGE_TYPE_LABELS,
  CHANGE_TYPES,
  frontmatterSchema,
  STAGE_LABELS,
  STAGES,
} from './schema.js';
import type { Audience, ChangeType, FootprintArea, Frontmatter, Stage, Visual } from './schema.js';
import { entryFilename, slugify } from './slug.js';
import { parseVisuals } from './visuals.js';

export const GH_PR_FIELDS = [
  'number',
  'title',
  'body',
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
  body: z
    .string()
    .nullish()
    .transform((value) => value ?? ''),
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

type SectionKind = 'behavior' | 'why' | 'changes' | 'visuals' | 'changelog';

const SECTION_ALIASES: ReadonlyArray<readonly [SectionKind, ReadonlyArray<string>]> = [
  [
    'behavior',
    ['behavior change', 'behaviour change', 'behavior', 'behaviour', 'intent', 'impact'],
  ],
  ['why', ['why', 'motivation', 'context', 'problem', 'background']],
  ['changes', ['what changed', 'changes', 'summary', 'description', 'what', 'overview']],
  ['visuals', ['visuals', 'screenshots', 'screenshot', 'before after', 'demo', 'preview', 'media']],
  ['changelog', ['changelog', 'release notes', 'release note', 'shiplog']],
];

function classify(section: Section): SectionKind | undefined {
  return SECTION_ALIASES.find(([, aliases]) => aliases.includes(section.key))?.[0];
}

export interface Directives {
  readonly type?: ChangeType;
  readonly stage?: Stage;
  readonly audience?: ReadonlyArray<Audience>;
  readonly tags: ReadonlyArray<string>;
  readonly summary?: string;
  readonly title?: string;
  readonly skip: boolean;
  readonly warnings: ReadonlyArray<string>;
}

const CHECKBOX = /^\s*[-*+]\s+\[([ xX])\]\s+(.+?)\s*$/;
const KEY_VALUE = /^\s*(?:[-*+]\s+)?([a-zA-Z]+)\s*:\s*(.*?)\s*$/;

const TYPE_BY_LABEL = new Map<string, ChangeType>([
  ...CHANGE_TYPES.flatMap((type): Array<[string, ChangeType]> => [
    [type, type],
    [CHANGE_TYPE_LABELS[type].toLowerCase(), type],
  ]),
  ['bugfix', 'fix'],
  ['bug', 'fix'],
]);
const AUDIENCE_BY_LABEL = new Map<string, Audience>([
  ...AUDIENCES.flatMap((audience): Array<[string, Audience]> => [
    [audience, audience],
    [AUDIENCE_LABELS[audience].toLowerCase(), audience],
  ]),
  ['user', 'users'],
  ['end user', 'users'],
  ['customers', 'users'],
  ['developer', 'developers'],
  ['devs', 'developers'],
  ['api', 'developers'],
  ['operator', 'operators'],
  ['ops', 'operators'],
]);

const STAGE_BY_LABEL = new Map<string, Stage>(
  STAGES.flatMap((stage) => [
    [stage, stage],
    [STAGE_LABELS[stage].toLowerCase(), stage],
  ]),
);

export function parseDirectives(section: string): Directives {
  const warnings: Array<string> = [];
  const tags: Array<string> = [];
  let type: ChangeType | undefined;
  let stage: Stage | undefined;
  let audience: Array<Audience> | undefined;
  let summary: string | undefined;
  let title: string | undefined;
  let skip = false;

  for (const line of section.split(/\r?\n/)) {
    const box = CHECKBOX.exec(line);
    if (box) {
      if (box[1] === ' ') {
        continue;
      }
      const label = toPlainText(box[2] ?? '').toLowerCase();
      const boxType = TYPE_BY_LABEL.get(label);
      const boxStage = STAGE_BY_LABEL.get(label);
      if (boxType) {
        if (type && type !== boxType) {
          warnings.push(`Several change types are ticked; using "${type}".`);
        } else {
          type = boxType;
        }
      } else if (boxStage) {
        stage = boxStage;
      } else if (label === 'skip' || label.startsWith('skip changelog')) {
        skip = true;
      }
      continue;
    }

    const pair = KEY_VALUE.exec(line);
    if (!pair) {
      continue;
    }
    const key = (pair[1] ?? '').toLowerCase();
    const value = (pair[2] ?? '').trim();
    if (!value) {
      continue;
    }

    switch (key) {
      case 'type': {
        const found = TYPE_BY_LABEL.get(value.toLowerCase());
        if (found) {
          type = found;
        } else {
          warnings.push(`Unknown change type "${value}". Use one of: ${CHANGE_TYPES.join(', ')}.`);
        }
        break;
      }
      case 'stage': {
        const found = STAGE_BY_LABEL.get(value.toLowerCase());
        if (found) {
          stage = found;
        } else {
          warnings.push(`Unknown stage "${value}". Use one of: ${STAGES.join(', ')}.`);
        }
        break;
      }
      case 'audience': {
        const found: Array<Audience> = [];
        for (const part of value.split(/\s*,\s*/).filter(Boolean)) {
          const match = AUDIENCE_BY_LABEL.get(part.toLowerCase());
          if (match) {
            found.push(match);
          } else {
            warnings.push(`Unknown audience "${part}". Use any of: ${AUDIENCES.join(', ')}.`);
          }
        }
        if (found.length > 0) {
          audience = [...new Set(found)];
        }
        break;
      }
      case 'tags':
        tags.push(...splitTags(value));
        break;
      case 'summary':
        summary = toPlainText(value);
        break;
      case 'title':
        title = toPlainText(value);
        break;
      case 'skip':
        skip = /^(true|yes|y|1)$/i.test(value);
        break;
    }
  }

  return {
    ...(type ? { type } : {}),
    ...(stage ? { stage } : {}),
    ...(audience ? { audience } : {}),
    ...(summary ? { summary } : {}),
    ...(title ? { title } : {}),
    tags,
    skip,
    warnings,
  };
}

function splitTags(value: string): Array<string> {
  return value
    .split(/[,\s]+/)
    .map((raw) => slugify(raw.replace(/^#/, '')).slice(0, 40))
    .filter((tag) => tag && tag !== 'change');
}

const CONVENTIONAL = /^\s*([a-zA-Z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/;

export const TITLE_ONLY_WARNING =
  'No .shiplog/ file in this pull request and no Claude draft, so the entry uses the pull request title.';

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

const PROCESS_SECTIONS = /^(test|tests|testing|how to test|test plan|checklist|verification|qa)$/;
const HEADLINE_MAX = 120;
const SENTENCE_BREAK = /[.!?]\s+\S/;
const NO_BEHAVIOR_CHANGE = /^(none|no behaviou?r changes?)\.?$/i;
const FOOTER = /^\s*(?:🤖\s*)?(?:generated with\b.*|co-authored-by:.*)$/gim;

function stripFooters(markdown: string): string {
  return markdown.replaceAll(FOOTER, '');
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

  const { preamble, sections } = splitSections(stripFooters(stripComments(pr.body)));
  const byKind = new Map<SectionKind, Array<Section>>();
  for (const section of sections) {
    const kind = classify(section);
    if (kind) {
      byKind.set(kind, [...(byKind.get(kind) ?? []), section]);
    }
  }
  const first = (kind: SectionKind) => byKind.get(kind)?.[0];

  const directives = parseDirectives(first('changelog')?.content ?? '');
  if (directives.skip) {
    return { kind: 'skip', reason: 'the entry says skip' };
  }

  const warnings = [...directives.warnings];
  const behaviorSection = first('behavior');
  const structured = behaviorSection !== undefined || first('changes') !== undefined;
  const behaviorText = (behaviorSection?.content ?? preamble).trim();
  const unchanged = NO_BEHAVIOR_CHANGE.test(behaviorText);
  const behavior = unchanged ? '' : behaviorText;
  const why = first('why')?.content.trim() ?? '';
  const parsedTitle = parseTitle(pr.title);
  const labelType = typeFromLabels(labels, config.ingest.labels);
  const verb = verbTrait(parsedTitle.title);
  const internal = unchanged || parsedTitle.prefixTag === INTERNAL_TAG || isInternalOnly(pr.files);
  const derivedTags = [
    ...tagsFromLabels(labels, config.ingest.labelTags),
    ...(parsedTitle.prefixTag ? [parsedTitle.prefixTag] : []),
    ...(internal ? [INTERNAL_TAG] : []),
  ];
  const type =
    directives.type ??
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

  const loose = structured
    ? []
    : sections.filter((section) => !classify(section) && !PROCESS_SECTIONS.test(section.key));
  if (!pr.body.trim()) {
    warnings.push(TITLE_ONLY_WARNING);
  } else if (!behaviorText) {
    warnings.push(
      'Add a "## Behavior change" section that says what behaves differently now, or "No behavior change".',
    );
  }

  const visuals: Array<Visual> = (byKind.get('visuals') ?? []).flatMap((section) =>
    parseVisuals(section.content),
  );

  const changes =
    first('changes')?.content.trim() ??
    loose
      .filter((section) => section.content.trim())
      .map((section) => `### ${section.heading}\n\n${section.content.trim()}`)
      .join('\n\n');

  const lead = splitFirstParagraph(behavior);
  const headline =
    lead.first.length <= HEADLINE_MAX && !SENTENCE_BREAK.test(lead.first)
      ? lead.first.replace(/\.$/, '')
      : '';
  if (lead.first && !headline && !directives.title) {
    warnings.push(
      `Open "## Behavior change" with a one-sentence headline under ${String(HEADLINE_MAX)} characters. It becomes the entry title, so the PR title is used for now.`,
    );
  }
  const detail = headline ? lead.rest : behavior;
  const title = truncate(directives.title ?? (headline || parsedTitle.title), 160);

  const summary = truncate(
    directives.summary ??
      (firstParagraph(detail) ||
        firstParagraph(changes) ||
        firstParagraph(why) ||
        parsedTitle.title),
    280,
  );

  const bodyParts: Array<string> = [];
  if (detail) {
    bodyParts.push(`## Behavior change\n\n${detail}`);
  }
  if (why) {
    bodyParts.push(`## Why\n\n${why}`);
  }
  if (changes) {
    bodyParts.push(`## What changed\n\n${changes}`);
  }
  const body = htmlImagesToMarkdown(bodyParts.join('\n\n'));

  const tags = [
    ...new Set([
      ...directives.tags,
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
    ...(directives.stage ? { stage: directives.stage } : {}),
    ...(directives.audience ? { audience: [...directives.audience] } : {}),
    summary,
    tags,
    authors: author ? [author] : [],
    pr: { number: pr.number, url: pr.url, title: truncate(parsedTitle.title, 200) },
    ...(pr.mergeCommit?.oid ? { commit: pr.mergeCommit.oid.slice(0, 12) } : {}),
    footprint: computeFootprint(pr.files, config.areas),
    visuals,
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
      body,
      warnings,
    },
  };
}

export function toSerializable(data: Frontmatter): Record<string, unknown> {
  const { draft, ...rest } = data;
  return draft ? { ...rest, draft } : rest;
}
