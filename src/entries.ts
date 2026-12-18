import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describeIssues, ShiplogError } from './errors.js';
import { isNotFound } from './config.js';
import { parseFrontmatter } from './frontmatter.js';
import { frontmatterSchema } from './schema.js';
import type { Entry } from './schema.js';

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const IGNORED = /^(readme|_)/i;

export interface LoadOptions {
  readonly includeDrafts?: boolean;
}

export async function listEntryFiles(dir: string): Promise<Array<string>> {
  let names: Array<string>;
  try {
    names = await readdir(dir);
  } catch (error) {
    if (isNotFound(error)) {
      return [];
    }
    throw error;
  }
  return names
    .filter((name) => name.endsWith('.md') && !IGNORED.test(name))
    .sort()
    .map((name) => path.join(dir, name));
}

export function parseEntry(source: string, file: string): Entry {
  const slug = path.basename(file, '.md');
  if (!SLUG.test(slug)) {
    throw new ShiplogError(`${file}: invalid filename`, [
      'use lowercase letters, digits and dashes, e.g. 2026-01-31-faster-search.md',
    ]);
  }
  const { data, body } = parseFrontmatter(source, file);
  const result = frontmatterSchema.safeParse(data ?? {});
  if (!result.success) {
    throw new ShiplogError(`${file}: invalid entry`, describeIssues(result.error));
  }
  return { slug, file, data: result.data, body };
}

export async function loadEntries(dir: string, options: LoadOptions = {}): Promise<Array<Entry>> {
  const files = await listEntryFiles(dir);
  const entries: Array<Entry> = [];
  const problems: Array<string> = [];

  for (const file of files) {
    try {
      entries.push(parseEntry(await readFile(file, 'utf8'), file));
    } catch (error) {
      if (!(error instanceof ShiplogError)) {
        throw error;
      }
      problems.push(...flatten(error));
    }
  }

  const seenPrs = new Map<number, string>();
  for (const entry of entries) {
    const number = entry.data.pr?.number;
    if (number === undefined) {
      continue;
    }
    const previous = seenPrs.get(number);
    if (previous) {
      problems.push(`${entry.file}: PR #${number} is already used by ${previous}`);
    }
    seenPrs.set(number, entry.file);
  }

  if (problems.length > 0) {
    throw new ShiplogError(`Found ${problems.length} problem(s) in ${dir}`, problems);
  }

  return sortEntries(options.includeDrafts ? entries : entries.filter((e) => !e.data.draft));
}

function flatten(error: ShiplogError): Array<string> {
  if (error.details.length === 0) {
    return [error.message];
  }
  return error.details.map((detail) => `${error.message}: ${detail}`);
}

export function sortEntries(entries: ReadonlyArray<Entry>): Array<Entry> {
  return [...entries].sort(
    (a, b) =>
      b.data.date.localeCompare(a.data.date) ||
      (b.data.pr?.number ?? 0) - (a.data.pr?.number ?? 0) ||
      a.slug.localeCompare(b.slug),
  );
}

export interface DayGroup {
  readonly date: string;
  readonly entries: ReadonlyArray<Entry>;
}

export function groupByDay(entries: ReadonlyArray<Entry>): Array<DayGroup> {
  const groups: Array<{ date: string; entries: Array<Entry> }> = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last?.date === entry.data.date) {
      last.entries.push(entry);
    } else {
      groups.push({ date: entry.data.date, entries: [entry] });
    }
  }
  return groups;
}
