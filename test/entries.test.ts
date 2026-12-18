import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { groupByDay, loadEntries, parseEntry } from '../src/entries.js';
import { ShiplogError } from '../src/errors.js';
import { parseFrontmatter, serializeFrontmatter } from '../src/frontmatter.js';
import { entryFilename, slugify } from '../src/slug.js';
import { tempDir } from './helpers.js';

const BASE: Record<string, string> = {
  title: 'Faster search',
  date: '2026-12-02',
  type: 'improvement',
  summary: 'Results show up as you type.',
};

const valid = (overrides: Record<string, string> = {}) => {
  const fields = Object.entries({ ...BASE, ...overrides }).map(
    ([key, value]) => `${key}: ${value}`,
  );
  return `---\n${fields.join('\n')}\n---\n\n## Behavior change\n\nSpeed.\n`;
};

function failure(fn: () => void): string {
  try {
    fn();
  } catch (error) {
    return error instanceof ShiplogError ? error.format() : String(error);
  }
  return 'no error';
}

describe('slugify', () => {
  it('normalizes accents, punctuation and length', () => {
    expect(slugify("Café menus can't break")).toBe('cafe-menus-cant-break');
    expect(slugify('!!!')).toBe('change');
    expect(slugify('a'.repeat(30) + ' ' + 'b'.repeat(40)).length).toBeLessThanOrEqual(60);
    expect(entryFilename('2026-01-02', 'Hello World', 7)).toBe('2026-01-02-pr-7-hello-world.md');
  });
});

describe('frontmatter', () => {
  it('round-trips and omits empty values', () => {
    const text = serializeFrontmatter({ title: 'A', tags: [], stage: undefined, n: 1 }, 'Body');
    expect(text).toBe('---\ntitle: A\nn: 1\n---\n\nBody\n');
    expect(parseFrontmatter(text, 'x.md')).toEqual({ data: { title: 'A', n: 1 }, body: 'Body' });
  });

  it('keeps dates as strings and never evaluates code', () => {
    expect(parseFrontmatter('---\nd: 2026-01-02\n---\n', 'x.md').data).toEqual({ d: '2026-01-02' });
    expect(() => parseFrontmatter('no fence', 'x.md')).toThrow(/missing YAML frontmatter/);
    expect(() => parseFrontmatter('---\na: [\n---\n', 'x.md')).toThrow(/invalid YAML/);
  });
});

describe('parseEntry', () => {
  it('validates fields and filename', () => {
    expect(parseEntry(valid(), '/x/2026-12-02-faster-search.md').data.tags).toEqual([]);
    expect(() => parseEntry(valid(), '/x/Bad Name.md')).toThrow(/invalid filename/);
    expect(failure(() => parseEntry(valid({ type: 'shiny' }), '/x/a.md'))).toMatch(/type:/);
    expect(failure(() => parseEntry(valid({ date: '2026-02-30' }), '/x/a.md'))).toMatch(
      /real calendar date/,
    );
    expect(
      failure(() => parseEntry(valid({ visuals: '\n  - src: "javascript:alert(1)"' }), '/x/a.md')),
    ).toMatch(/http\(s\) URL or a relative path/);
  });
});

describe('loadEntries', () => {
  it('sorts newest first, hides drafts and ignores README files', async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, 'README.md'), '# notes');
    await writeFile(path.join(dir, 'a.md'), valid({ date: '2026-11-01' }));
    await writeFile(path.join(dir, 'b.md'), valid());
    await writeFile(path.join(dir, 'c.md'), valid({ draft: 'true' }));
    const entries = await loadEntries(dir);
    expect(entries.map((entry) => entry.slug)).toEqual(['b', 'a']);
    expect(await loadEntries(dir, { includeDrafts: true })).toHaveLength(3);
    expect(groupByDay(entries).map((group) => group.date)).toEqual(['2026-12-02', '2026-11-01']);
  });

  it('reports every broken file and duplicate PR numbers at once', async () => {
    const dir = await tempDir();
    const pr = { pr: '\n  number: 3\n  url: https://github.com/a/b/pull/3' };
    await writeFile(path.join(dir, 'a.md'), valid(pr));
    await writeFile(path.join(dir, 'b.md'), valid(pr));
    await writeFile(path.join(dir, 'c.md'), valid({ type: 'nope' }));
    await writeFile(path.join(dir, 'd.md'), 'nothing');
    const rejected = await loadEntries(dir).catch((error: unknown) => error);
    expect(rejected).toBeInstanceOf(ShiplogError);
    const details = (rejected as ShiplogError).details.join('\n');
    expect(details).toMatch(/c\.md: invalid entry: type/);
    expect(details).toMatch(/d\.md: missing YAML frontmatter/);
    expect(details).toMatch(/PR #3 is already used/);
  });

  it('returns nothing for a missing directory', async () => {
    const dir = await tempDir();
    await mkdir(path.join(dir, 'empty'));
    expect(await loadEntries(path.join(dir, 'missing'))).toEqual([]);
  });
});
