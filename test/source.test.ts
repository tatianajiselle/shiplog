import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pullRequestToEntry, TITLE_ONLY_WARNING } from '../src/pr.js';
import {
  applySource,
  checkSourceFiles,
  resolveSource,
  sourceFileFor,
  sourceToBody,
} from '../src/source.js';
import { config, pr, tempDir } from './helpers.js';

const ENTRY =
  '---\ntype: fix\naudience: [operators]\ntags: [performance]\n---\n\n## Behavior change\n\nSearch no longer times out.\n\nBefore, long queries failed. Now they return in time.\n';

async function project(files: Record<string, string>): Promise<string> {
  const dir = await tempDir();
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), text);
  }
  return dir;
}

function entryOf(input: ReturnType<typeof pullRequestToEntry>) {
  if (input.kind !== 'entry') {
    throw new Error(`expected an entry, got ${input.reason}`);
  }
  return input.entry;
}

describe('entry sources', () => {
  it('uses a .shiplog file the pull request adds, and leaves it out of the footprint', async () => {
    const root = await project({ '.shiplog/fix-search.md': ENTRY });
    const pull = pr({
      body: '## Behavior change\n\nIgnored.',
      files: [
        { path: 'src/search.ts', additions: 4, deletions: 1 },
        { path: '.shiplog/fix-search.md', additions: 9, deletions: 0 },
      ],
    });
    const source = await resolveSource(pull, root, 'A draft that loses to the file.');
    expect(source).toMatchObject({ kind: 'file', path: '.shiplog/fix-search.md' });
    const entry = entryOf(pullRequestToEntry(applySource(pull, source), config()));
    expect(entry.data.title).toBe('Search no longer times out');
    expect(entry.data.summary).toBe('Before, long queries failed. Now they return in time.');
    expect(entry.data.type).toBe('fix');
    expect(entry.data.audience).toEqual(['operators']);
    expect(entry.data.tags).toContain('performance');
    expect(entry.data.footprint.reduce((sum, area) => sum + area.files, 0)).toBe(1);
    expect(entry.warnings).toEqual([]);
  });

  it('uses the Claude draft when the pull request adds no .shiplog file', async () => {
    const root = await project({});
    const pull = pr({ body: 'Ignored.' });
    const source = await resolveSource(pull, root, ENTRY);
    expect(source.kind).toBe('draft');
    expect(entryOf(pullRequestToEntry(applySource(pull, source), config())).data.title).toBe(
      'Search no longer times out',
    );
  });

  it('falls back to the pull request title with one warning', async () => {
    const root = await project({});
    const pull = pr({ body: '## Behavior change\n\nIgnored.' });
    const source = await resolveSource(pull, root, '  ');
    expect(source.kind).toBe('title');
    const entry = entryOf(pullRequestToEntry(applySource(pull, source), config()));
    expect(entry.data.title).toBe('Instant results while typing');
    expect(entry.data.summary).toBe('Instant results while typing');
    expect(entry.body).toBe('');
    expect(entry.warnings).toEqual([TITLE_ONLY_WARNING]);
  });

  it('skips a .shiplog file that is gone from the checkout', async () => {
    const root = await project({});
    const pull = pr({ files: [{ path: '.shiplog/old.md', additions: 3, deletions: 0 }] });
    expect((await resolveSource(pull, root)).kind).toBe('title');
  });

  it('honours skip in the header', async () => {
    const pull = applySource(pr(), { kind: 'draft', text: '---\nskip: true\n---\n\nInternal.' });
    expect(pullRequestToEntry(pull, config()).kind).toBe('skip');
  });

  it('accepts a file without a header', () => {
    expect(sourceToBody('## Behavior change\n\nIt works.', 'x.md')).toBe(
      '## Behavior change\n\nIt works.',
    );
  });

  it('names the file after the branch', () => {
    expect(sourceFileFor('feat/Instant search')).toBe('.shiplog/feat-instant-search.md');
  });

  it('reports bad headers and unknown values in .shiplog files', async () => {
    const root = await project({
      '.shiplog/good.md': ENTRY,
      '.shiplog/typo.md': '---\ntype: feture\n---\n\nIt works.',
      '.shiplog/extra.md': '---\nowner: me\n---\n\nIt works.',
    });
    const problems = await checkSourceFiles(root);
    expect(problems).toHaveLength(2);
    expect(problems.join('\n')).toContain('Unknown change type "feture"');
    expect(problems.join('\n')).toContain('.shiplog/extra.md: invalid header');
  });
});
