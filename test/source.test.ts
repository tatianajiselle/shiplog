import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ShiplogError } from '../src/errors.js';
import { pullRequestToEntry } from '../src/pr.js';
import {
  checkSourceFiles,
  parseWrittenEntry,
  resolveSource,
  sourceFileFor,
} from '../src/source.js';
import { config, pr, tempDir } from './helpers.js';

const ENTRY = [
  '---',
  'title: Search no longer times out.',
  'summary: Before, long queries failed. Now they return in time.',
  'type: fix',
  'audience: [operators]',
  'tags: [performance]',
  '---',
  '',
  '## Why',
  '',
  'Reported in #12.',
  '',
].join('\n');

async function project(files: Record<string, string>): Promise<string> {
  const dir = await tempDir();
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), text);
  }
  return dir;
}

describe('resolveSource', () => {
  it('prefers a .shiplog file the pull request adds over a draft', async () => {
    const root = await project({ '.shiplog/fix-search.md': ENTRY });
    const pull = pr({ files: [{ path: '.shiplog/fix-search.md', additions: 9, deletions: 0 }] });
    const source = await resolveSource(pull, root, '---\ntitle: Draft\nsummary: Loses.\n---');
    expect(source).toMatchObject({ kind: 'file', path: '.shiplog/fix-search.md' });
    const entry = pullRequestToEntry(pull, config(), { source });
    expect(entry.kind === 'entry' && entry.entry.data.title).toBe('Search no longer times out');
  });

  it('uses the draft when the pull request adds no .shiplog file', async () => {
    const source = await resolveSource(pr(), await project({}), ENTRY);
    expect(source.kind).toBe('draft');
  });

  it('falls back to the title for a blank draft or a file gone from the checkout', async () => {
    const root = await project({});
    expect((await resolveSource(pr(), root, '  ')).kind).toBe('title');
    const pull = pr({ files: [{ path: '.shiplog/old.md', additions: 3, deletions: 0 }] });
    expect((await resolveSource(pull, root)).kind).toBe('title');
  });

  it('refuses an invalid file instead of falling back', async () => {
    const root = await project({ '.shiplog/bad.md': '---\ntype: feature\n---\n' });
    const pull = pr({ files: [{ path: '.shiplog/bad.md', additions: 3, deletions: 0 }] });
    await expect(resolveSource(pull, root)).rejects.toThrow(ShiplogError);
  });
});

describe('parseWrittenEntry', () => {
  it('reads the header and body', () => {
    expect(parseWrittenEntry(ENTRY, 'x.md')).toEqual({
      skip: false,
      header: {
        title: 'Search no longer times out',
        summary: 'Before, long queries failed. Now they return in time.',
        type: 'fix',
        audience: ['operators'],
        tags: ['performance'],
      },
      body: '## Why\n\nReported in #12.',
      visuals: [],
    });
  });

  it('moves a Visuals section out of the body into visuals', () => {
    const text = [
      '---\ntitle: T\nsummary: S\n---',
      '## Why\n\nSlow.',
      '## Visuals\n\nBefore:\n\n```mermaid\nflowchart LR\n  A --> B\n\n## not a heading\n```\n\nAfter:\n\n```mermaid\nflowchart LR\n  A\n```',
      '## What changed\n\n- Faster.',
    ].join('\n\n');
    const written = parseWrittenEntry(text, 'x.md');
    expect(written.skip === false && written.body).toBe(
      '## Why\n\nSlow.\n\n## What changed\n\n- Faster.',
    );
    expect(written.skip === false && written.visuals).toEqual([
      {
        diagram: {
          before: 'flowchart LR\n  A --> B\n\n## not a heading',
          after: 'flowchart LR\n  A',
        },
      },
    ]);
  });

  it('needs only skip to leave a change out', () => {
    expect(parseWrittenEntry('---\nskip: true\n---\n', 'x.md')).toEqual({ skip: true });
  });

  it('rejects a missing header, a two-sentence title and unknown fields', () => {
    expect(() => parseWrittenEntry('## Why\n\nNo header.', 'x.md')).toThrow(/frontmatter/);
    expect(() =>
      parseWrittenEntry('---\ntitle: It works. Mostly.\nsummary: S\n---', 'x.md'),
    ).toThrow(ShiplogError);
    expect(() => parseWrittenEntry('---\ntitle: T\nsummary: S\nowner: me\n---', 'x.md')).toThrow(
      ShiplogError,
    );
  });
});

describe('source files', () => {
  it('names the file after the branch', () => {
    expect(sourceFileFor('feat/Instant search')).toBe('.shiplog/feat-instant-search.md');
  });

  it('reports every invalid .shiplog file', async () => {
    const root = await project({
      '.shiplog/good.md': ENTRY,
      '.shiplog/typo.md': '---\ntitle: T\nsummary: S\ntype: feture\n---\n',
      '.shiplog/empty.md': '---\ntype: fix\n---\n',
    });
    const problems = (await checkSourceFiles(root)).join('\n');
    expect(problems).toContain('.shiplog/typo.md: invalid header');
    expect(problems).toContain('feature');
    expect(problems).toContain('.shiplog/empty.md: invalid header');
    expect(problems).not.toContain('good.md');
  });
});
