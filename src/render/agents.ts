import { API_VERSION, changelogJsonSchema } from '../api.js';
import type { ApiEntry, ApiVisual, ChangelogApi } from '../api.js';
import { entryAudiences } from '../audience.js';
import {
  AUDIENCE_LABELS,
  CHANGE_TYPE_LABELS,
  CHANGE_TYPES,
  isCompare,
  isDiagram,
  pullRequestRef,
  STAGE_LABELS,
} from '../schema.js';
import type { Entry, FootprintArea, Visual } from '../schema.js';
import { joinUrl, resolveAsset } from './assets.js';
import { entryPath, href } from './components.js';
import type { RenderContext } from './components.js';
import { formatNumber, plural } from './format.js';
import { groupPath } from './groups.js';
import type { Group } from './groups.js';

export const LLMS_PATH = 'llms.txt';
export const LLMS_FULL_PATH = 'llms-full.txt';
export const API_PATH = 'changelog.json';
export const API_SCHEMA_PATH = 'changelog.schema.json';
const LLMS_RECENT = 100;

export function entryMarkdownPath(entry: Entry): string {
  return `entries/${entry.slug}.md`;
}

export function publicUrl(ctx: RenderContext, path = ''): string {
  return ctx.url ? joinUrl(ctx.url, path) : href(ctx, path);
}

function assetBase(ctx: RenderContext): string {
  return publicUrl(ctx).replace(/\/*$/, '/');
}

function oneLine(value: string): string {
  return value.replaceAll(/\s+/g, ' ').trim();
}

function linkText(value: string): string {
  return oneLine(value).replaceAll(/[\\[\]]/g, String.raw`\$&`);
}

function fence(language: string, content: string): string {
  const longest = Math.max(2, ...[...content.matchAll(/`+/g)].map((match) => match[0].length));
  const marker = '`'.repeat(longest + 1);
  return `${marker}${language}\n${content.trim()}\n${marker}`;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

function mapOutsideFences(source: string, map: (line: string) => string): string {
  let open: string | undefined;
  return source
    .split('\n')
    .map((line) => {
      const marker = FENCE.exec(line)?.[1];
      if (open !== undefined) {
        if (marker?.startsWith(open.charAt(0)) && marker.length >= open.length) {
          open = undefined;
        }
        return line;
      }
      if (marker) {
        open = marker;
        return line;
      }
      return map(line);
    })
    .join('\n');
}

const INLINE_TARGET = /(!?\[(?:[^\]\\]|\\.)*\]\()(<[^>]*>|[^)\s]+)/g;
const REFERENCE_TARGET = /^(\s{0,3}\[(?:[^\]\\]|\\.)+\]:\s*)(<[^>]*>|\S+)/;

function rebaseTarget(target: string, base: string): string {
  const bracketed = target.startsWith('<');
  const inner = bracketed ? target.slice(1, -1) : target;
  if (inner.startsWith('#') || /^mailto:/i.test(inner)) {
    return target;
  }
  const resolved = resolveAsset(inner, base);
  return bracketed ? `<${resolved}>` : resolved;
}

export function rebaseMarkdown(source: string, base: string): string {
  return mapOutsideFences(source, (line) =>
    line
      .split(/(`+[^`]*`+)/)
      .map((part, index) =>
        index % 2 === 1
          ? part
          : part.replaceAll(
              INLINE_TARGET,
              (_, open: string, target: string) => open + rebaseTarget(target, base),
            ),
      )
      .join('')
      .replace(
        REFERENCE_TARGET,
        (_, open: string, target: string) => open + rebaseTarget(target, base),
      ),
  );
}

export function shiftHeadings(source: string, by: number): string {
  return mapOutsideFences(source, (line) =>
    line.replace(
      /^(\s{0,3})(#{1,6})(?=\s|$)/,
      (_, indent: string, hashes: string) =>
        `${indent}${'#'.repeat(Math.min(6, hashes.length + by))}`,
    ),
  );
}

function apiVisual(visual: Visual, base: string): ApiVisual {
  const notes = {
    ...(visual.caption ? { caption: visual.caption } : {}),
    ...(visual.alt ? { alt: visual.alt } : {}),
  };
  if (isDiagram(visual)) {
    return typeof visual.diagram === 'string'
      ? { kind: 'diagram', language: 'mermaid', source: visual.diagram, ...notes }
      : { kind: 'diagram-compare', language: 'mermaid', ...visual.diagram, ...notes };
  }
  if (isCompare(visual)) {
    return {
      kind: 'compare',
      before: resolveAsset(visual.before, base),
      after: resolveAsset(visual.after, base),
      ...notes,
    };
  }
  return { kind: 'image', src: resolveAsset(visual.src, base), ...notes };
}

function byChurn(footprint: ReadonlyArray<FootprintArea>): Array<FootprintArea> {
  return [...footprint].sort(
    (a, b) =>
      b.additions + b.deletions - (a.additions + a.deletions) || a.area.localeCompare(b.area),
  );
}

export function apiEntry(ctx: RenderContext, entry: Entry): ApiEntry {
  const { data } = entry;
  const base = assetBase(ctx);
  const footprint = byChurn(data.footprint);
  return {
    id: entry.slug,
    url: publicUrl(ctx, entryPath(entry)),
    markdownUrl: publicUrl(ctx, entryMarkdownPath(entry)),
    title: data.title,
    date: data.date,
    type: data.type,
    typeLabel: CHANGE_TYPE_LABELS[data.type],
    ...(data.stage ? { stage: data.stage } : {}),
    summary: data.summary,
    body: rebaseMarkdown(entry.body, base),
    tags: data.tags,
    audiences: entryAudiences(entry, ctx.config),
    areas: footprint.map((area) => area.area),
    footprint: footprint.map(({ area, files, additions, deletions }) => ({
      area,
      files,
      additions,
      deletions,
    })),
    authors: data.authors,
    ...(data.pr ? { pr: { number: data.pr.number, url: data.pr.url } } : {}),
    ...(data.commit ? { commit: data.commit } : {}),
    visuals: data.visuals.map((visual) => apiVisual(visual, base)),
  };
}

export interface AgentGroups {
  readonly areas: ReadonlyArray<Group>;
  readonly audiences: ReadonlyArray<Group>;
}

export function changelogApi(
  ctx: RenderContext,
  entries: ReadonlyArray<Entry>,
  groups: AgentGroups,
): ChangelogApi {
  const { config } = ctx;
  const audiencesByArea = new Map(config.areas.map((area) => [area.name, area.audience]));
  const groupUrl = (group: Group, shown: boolean) =>
    shown ? { url: publicUrl(ctx, groupPath(group)) } : {};
  return {
    $schema: publicUrl(ctx, API_SCHEMA_PATH),
    version: API_VERSION,
    title: config.title,
    ...(config.description ? { description: config.description } : {}),
    home: publicUrl(ctx),
    generator: ctx.generator,
    ...(entries[0] ? { updated: entries[0].data.date } : {}),
    count: entries.length,
    types: CHANGE_TYPES.map((type) => ({
      id: type,
      label: CHANGE_TYPE_LABELS[type],
      count: entries.filter((entry) => entry.data.type === type).length,
    })).filter((facet) => facet.count > 0),
    audiences: groups.audiences.map((group) => ({
      id: group.key,
      label: group.label,
      count: group.entries.length,
      ...groupUrl(group, ctx.views.audiences),
    })),
    areas: groups.areas.map((group) => ({
      id: group.slug,
      label: group.label,
      count: group.entries.length,
      audiences: audiencesByArea.get(group.key) ?? [],
      ...groupUrl(group, ctx.views.areas),
    })),
    entries: entries.map((entry) => apiEntry(ctx, entry)),
  };
}

export function changelogSchemaFile(ctx: RenderContext): string {
  return `${JSON.stringify(changelogJsonSchema(publicUrl(ctx, API_SCHEMA_PATH)), null, 2)}\n`;
}

export function changelogJsonFile(
  ctx: RenderContext,
  entries: ReadonlyArray<Entry>,
  groups: AgentGroups,
): string {
  return `${JSON.stringify(changelogApi(ctx, entries, groups), null, 2)}\n`;
}

function visualMarkdown(visual: ApiVisual): string {
  const alt = (suffix: string) => linkText([visual.alt ?? visual.caption ?? '', suffix].join(' '));
  const caption = visual.caption ? `\n\n*${oneLine(visual.caption)}*` : '';
  switch (visual.kind) {
    case 'image':
      return `![${alt('')}](${visual.src})${caption}`;
    case 'compare':
      return `Before: ![${alt('(before)')}](${visual.before})\n\nAfter: ![${alt('(after)')}](${visual.after})${caption}`;
    case 'diagram':
      return `${fence('mermaid', visual.source)}${caption}`;
    case 'diagram-compare':
      return `Before:\n\n${fence('mermaid', visual.before)}\n\nAfter:\n\n${fence('mermaid', visual.after)}${caption}`;
  }
}

function factLines(ctx: RenderContext, item: ApiEntry): Array<string> {
  const areas = item.footprint.map(
    (area) =>
      `${area.area} (${plural(area.files, 'file')}, +${formatNumber(area.additions)} −${formatNumber(area.deletions)})`,
  );
  const facts: Array<[string, string | undefined]> = [
    ['Date', item.date],
    ['Type', item.typeLabel],
    ['Stage', item.stage ? STAGE_LABELS[item.stage] : undefined],
    [
      'Audience',
      ctx.views.audiences
        ? item.audiences.map((audience) => AUDIENCE_LABELS[audience]).join(', ') || 'Internal only'
        : undefined,
    ],
    ['Areas', areas.join('; ') || undefined],
    ['Tags', item.tags.join(', ') || undefined],
    ['Authors', item.authors.join(', ') || undefined],
    ['Pull request', item.pr ? `[${pullRequestRef(item.pr)}](${item.pr.url})` : undefined],
    ['Commit', item.commit],
    ['Web page', item.url],
  ];
  return facts.flatMap(([label, value]) => (value ? [`- ${label}: ${value}`] : []));
}

export function entryMarkdown(ctx: RenderContext, entry: Entry, level = 1): string {
  const item = apiEntry(ctx, entry);
  const heading = '#'.repeat(level);
  const parts = [
    `${heading} ${oneLine(item.title)}`,
    `> ${oneLine(item.summary)}`,
    factLines(ctx, item).join('\n'),
    ...item.visuals.map(visualMarkdown),
    item.body.trim() ? shiftHeadings(item.body.trim(), level - 1) : '',
  ];
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}

function entryLine(ctx: RenderContext, entry: Entry): string {
  const { data } = entry;
  return `- [${linkText(data.title)}](${publicUrl(ctx, entryMarkdownPath(entry))}): ${data.date} · ${CHANGE_TYPE_LABELS[data.type]} · ${oneLine(data.summary)}`;
}

function intro(ctx: RenderContext, entries: ReadonlyArray<Entry>): string {
  const { config } = ctx;
  const description =
    config.description || `Shiplog for ${config.title}: what behaves differently, and since when.`;
  const span =
    entries.length > 0
      ? ` ${plural(entries.length, 'change')}, ${entries.at(-1)?.data.date ?? ''} to ${entries[0]?.data.date ?? ''}, newest first.`
      : '';
  return `# ${oneLine(config.title)}\n\n> ${oneLine(description)}${span}`;
}

export function llmsTxt(
  ctx: RenderContext,
  entries: ReadonlyArray<Entry>,
  groups: AgentGroups,
): string {
  const types = CHANGE_TYPES.map((type) => CHANGE_TYPE_LABELS[type]).join(', ');
  const sections = [
    intro(ctx, entries),
    [
      `Each change has a type (${types}), a one-line summary of what behaves differently, the subsystems it touched, and a Markdown copy at the link below.`,
      ctx.views.audiences
        ? `Audience says who notices a change: ${Object.values(AUDIENCE_LABELS).join(', ')}, or none for internal work.`
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    [
      '## Data',
      '',
      `- [changelog.json](${publicUrl(ctx, API_PATH)}): every change as structured JSON, newest first`,
      `- [changelog.schema.json](${publicUrl(ctx, API_SCHEMA_PATH)}): JSON Schema for changelog.json`,
      `- [llms-full.txt](${publicUrl(ctx, LLMS_FULL_PATH)}): every change in full as one Markdown file`,
      ...(ctx.feeds ? [`- [Atom feed](${publicUrl(ctx, 'feed.xml')}): the latest changes`] : []),
    ].join('\n'),
    ['## Changes', '', ...entries.slice(0, LLMS_RECENT).map((entry) => entryLine(ctx, entry))].join(
      '\n',
    ),
    ...(ctx.views.areas ? [groupSection(ctx, '## Subsystems', groups.areas)] : []),
    ...(ctx.views.audiences ? [groupSection(ctx, '## Audiences', groups.audiences)] : []),
    ...(entries.length > LLMS_RECENT
      ? [
          [
            '## Optional',
            '',
            ...entries.slice(LLMS_RECENT).map((entry) => entryLine(ctx, entry)),
          ].join('\n'),
        ]
      : []),
  ];
  return `${sections.join('\n\n')}\n`;
}

function groupSection(ctx: RenderContext, heading: string, groups: ReadonlyArray<Group>): string {
  return [
    heading,
    '',
    ...groups.map(
      (group) =>
        `- [${linkText(group.label)}](${publicUrl(ctx, groupPath(group))}): ${plural(group.entries.length, 'change')}`,
    ),
  ].join('\n');
}

export function llmsFullTxt(ctx: RenderContext, entries: ReadonlyArray<Entry>): string {
  return `${[intro(ctx, entries), ...entries.map((entry) => entryMarkdown(ctx, entry, 2).trim())].join('\n\n---\n\n')}\n`;
}
