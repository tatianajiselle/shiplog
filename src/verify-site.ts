import path from 'node:path';
import { changelogApiSchema } from './api.js';
import { describeIssues } from './errors.js';
import type { OutputFile } from './render/site.js';

export interface VerifyOptions {
  readonly base: string;
  readonly url?: string | undefined;
  readonly extraPaths: Iterable<string>;
}

const HTML_TAG = /<(a|link|img|script|source)\b[^>]*>/gi;
const HTML_ATTR = /\s(href|src)\s*=\s*"([^"]*)"/gi;
const JSON_LD = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi;
const MD_INLINE = /!?\[(?:[^\]\\]|\\.)*\]\((<[^>]*>|[^)\s]+)/g;
const MD_REFERENCE = /^\s{0,3}\[(?:[^\]\\]|\\.)+\]:\s*(<[^>]*>|\S+)/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#96;': '`',
};

function unescapeAttr(value: string): string {
  return value.replaceAll(/&(amp|lt|gt|quot|#39|#96);/g, (entity) => ENTITIES[entity] ?? entity);
}

function htmlTargets(content: string): Array<string> {
  const targets: Array<string> = [];
  for (const tag of content.matchAll(HTML_TAG)) {
    for (const attr of tag[0].matchAll(HTML_ATTR)) {
      targets.push(unescapeAttr(attr[2] ?? ''));
    }
  }
  return targets;
}

function markdownTargets(content: string): Array<string> {
  const targets: Array<string> = [];
  let open: string | undefined;
  for (const line of content.split('\n')) {
    const marker = FENCE.exec(line)?.[1];
    if (open !== undefined) {
      if (marker?.startsWith(open.charAt(0)) && marker.length >= open.length) {
        open = undefined;
      }
      continue;
    }
    if (marker) {
      open = marker;
      continue;
    }
    const outsideCode = line
      .split(/(`+[^`]*`+)/)
      .filter((_, index) => index % 2 === 0)
      .join('');
    for (const match of outsideCode.matchAll(MD_INLINE)) {
      targets.push(match[1] ?? '');
    }
    const reference = MD_REFERENCE.exec(outsideCode)?.[1];
    if (reference) {
      targets.push(reference);
    }
  }
  return targets.map((target) =>
    target.startsWith('<') && target.endsWith('>') ? target.slice(1, -1) : target,
  );
}

type Resolution = { kind: 'skip' } | { kind: 'internal'; path: string } | { kind: 'outside' };

function resolveTarget(
  target: string,
  from: string,
  base: string,
  url: string | undefined,
): Resolution {
  const trimmed = target.trim();
  if (trimmed === '' || trimmed.startsWith('#')) {
    return { kind: 'skip' };
  }
  const clean = trimmed.replace(/[?#].*$/, '');
  let rest: string;
  if (url !== undefined && (clean === url || clean.startsWith(`${url}/`))) {
    rest = clean.slice(url.length).replace(/^\/+/, '');
  } else if (SCHEME.test(clean) || clean.startsWith('//')) {
    return { kind: 'skip' };
  } else if (clean.startsWith('/')) {
    if (!(clean === base.slice(0, -1) || clean.startsWith(base))) {
      return { kind: 'outside' };
    }
    rest = clean.slice(base.length);
  } else {
    rest = path.posix.join(path.posix.dirname(from), clean);
    if (rest === '..' || rest.startsWith('../')) {
      return { kind: 'outside' };
    }
    if (rest === '.' || rest === './') {
      rest = '';
    }
  }
  try {
    return { kind: 'internal', path: decodeURIComponent(rest) };
  } catch {
    return { kind: 'internal', path: rest };
  }
}

function exists(available: ReadonlySet<string>, target: string): boolean {
  const normalized = target.replace(/^\/+/, '');
  if (normalized === '' || normalized.endsWith('/')) {
    return available.has(`${normalized}index.html`);
  }
  return available.has(normalized) || available.has(`${normalized}/index.html`);
}

function checkApi(content: string): Array<string> {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (error) {
    return [
      `changelog.json: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
    ];
  }
  const result = changelogApiSchema.safeParse(data);
  return result.success
    ? []
    : describeIssues(result.error).map((issue) => `changelog.json: ${issue}`);
}

function apiTargets(content: string): Array<string> {
  try {
    const result = changelogApiSchema.safeParse(JSON.parse(content));
    if (!result.success) {
      return [];
    }
    return result.data.entries.flatMap((entry) => [
      entry.url,
      entry.markdownUrl,
      ...entry.visuals.flatMap((visual) =>
        visual.kind === 'image'
          ? [visual.src]
          : visual.kind === 'compare'
            ? [visual.before, visual.after]
            : [],
      ),
    ]);
  } catch {
    return [];
  }
}

export function verifySite(
  files: ReadonlyArray<OutputFile>,
  options: VerifyOptions,
): Array<string> {
  const url = options.url?.replace(/\/+$/, '');
  const available = new Set<string>([...files.map((file) => file.path), ...options.extraPaths]);
  const problems: Array<string> = [];

  const api = files.find((file) => file.path === 'changelog.json');
  if (api) {
    problems.push(...checkApi(api.content));
  } else {
    problems.push('changelog.json: missing');
  }

  const schema = files.find((file) => file.path === 'changelog.schema.json');
  if (schema) {
    try {
      JSON.parse(schema.content);
    } catch {
      problems.push('changelog.schema.json: invalid JSON');
    }
  }

  for (const file of files) {
    let targets: Array<string>;
    if (file.path.endsWith('.html')) {
      targets = htmlTargets(file.content);
      let index = 0;
      for (const block of file.content.matchAll(JSON_LD)) {
        index++;
        try {
          JSON.parse(block[1] ?? '');
        } catch {
          problems.push(`${file.path}: JSON-LD block ${String(index)} is not valid JSON`);
        }
      }
    } else if (file.path.endsWith('.md') || file.path.endsWith('.txt')) {
      targets = markdownTargets(file.content);
    } else if (file.path === 'changelog.json') {
      targets = apiTargets(file.content);
    } else {
      continue;
    }

    const seen = new Set<string>();
    for (const target of targets) {
      if (seen.has(target)) {
        continue;
      }
      seen.add(target);
      const resolved = resolveTarget(target, file.path, options.base, url);
      if (resolved.kind === 'skip') {
        continue;
      }
      if (resolved.kind === 'outside') {
        problems.push(`${file.path}: link "${target}" points outside the site`);
      } else if (!exists(available, resolved.path)) {
        problems.push(`${file.path}: broken link "${target}"`);
      }
    }
  }

  return problems;
}
