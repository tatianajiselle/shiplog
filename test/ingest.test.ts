import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEntries } from '../src/entries.js';
import { fetchPullRequest, listMergedPullRequests } from '../src/github.js';
import type { Runner } from '../src/github.js';
import { findEntryForPr, ingestPullRequest } from '../src/ingest.js';
import { createEntry, init } from '../src/scaffold.js';
import { parseWrittenEntry } from '../src/source.js';
import { config, pr, tempDir } from './helpers.js';

describe('ingestPullRequest', () => {
  it('writes a valid entry once and is idempotent', async () => {
    const dir = await tempDir();
    const source = {
      kind: 'draft',
      entry: parseWrittenEntry('---\ntitle: T\nsummary: S\ntype: feature\ntags: search\n---', 'd'),
    } as const;
    const first = await ingestPullRequest(pr(), config(), dir, { source });
    expect(first.status).toBe('created');
    const second = await ingestPullRequest(pr(), config(), dir, { source });
    expect(second.status).toBe('skipped');

    const entries = await loadEntries(dir);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.data).toMatchObject({ type: 'feature', tags: ['search'] });
    const text = await readFile(entries[0]?.file ?? '', 'utf8');
    expect(text).not.toContain('draft');
  });

  it('overwrites in place with force, even after a retitle', async () => {
    const dir = await tempDir();
    await ingestPullRequest(pr(), config(), dir);
    const result = await ingestPullRequest(pr({ title: 'fix: new title' }), config(), dir, {
      force: true,
    });
    expect(result.status).toBe('updated');
    expect(await readdir(dir)).toHaveLength(1);
    expect((await loadEntries(dir))[0]?.data.title).toBe('New title');
  });

  it('finds entries by frontmatter when the filename was changed by hand', async () => {
    const dir = await tempDir();
    const result = await ingestPullRequest(pr(), config(), dir);
    if (result.status === 'skipped') {
      throw new Error('unexpected skip');
    }
    const renamed = path.join(dir, 'renamed.md');
    await writeFile(renamed, await readFile(result.file, 'utf8'));
    await writeFile(result.file, 'broken');
    await writeFile(path.join(dir, 'zz-broken.md'), 'broken');
    expect(await findEntryForPr(dir, 42)).toBe(result.file);
    await writeFile(result.file, '');
    expect(await findEntryForPr(path.join(dir), 99)).toBeUndefined();
  });

  it('does not write anything for skipped pull requests', async () => {
    const dir = await tempDir();
    const result = await ingestPullRequest(
      pr({ labels: [{ name: 'no-changelog' }] }),
      config(),
      dir,
    );
    expect(result.status).toBe('skipped');
    expect(await readdir(dir)).toEqual([]);
  });
});

describe('github', () => {
  it('requests the fields it needs and parses the result', async () => {
    const calls: Array<ReadonlyArray<string>> = [];
    const runner: Runner = (args) => {
      calls.push(args);
      return Promise.resolve(
        JSON.stringify({
          number: 7,
          title: 'fix: x',
          url: 'https://github.com/a/b/pull/7',
          mergedAt: '2026-01-01T00:00:00Z',
          labels: [],
          files: [],
        }),
      );
    };
    const result = await fetchPullRequest(7, 'a/b', runner);
    expect(result.number).toBe(7);
    expect(calls[0]).toEqual([
      'pr',
      'view',
      '7',
      '--json',
      'number,title,url,mergedAt,mergeCommit,author,labels,files',
      '--repo',
      'a/b',
    ]);
  });

  it('lists merged numbers oldest first', async () => {
    const runner: Runner = () => Promise.resolve('[{"number":9},{"number":3},{"nope":1}]');
    expect(await listMergedPullRequests({ limit: 5, base: 'main' }, runner)).toEqual([3, 9]);
  });
});

describe('scaffold', () => {
  it('creates project files without clobbering existing ones', async () => {
    const dir = await tempDir();
    const first = await init(dir);
    expect(first.every((result) => result.status === 'created')).toBe(true);
    await writeFile(path.join(dir, 'shiplog.config.json'), '{"title":"Mine"}');
    const second = await init(dir);
    expect(second.every((result) => result.status === 'exists')).toBe(true);
    expect(await readFile(path.join(dir, 'shiplog.config.json'), 'utf8')).toBe('{"title":"Mine"}');
    expect(
      (await init(dir, { force: true })).some((result) => result.status === 'overwritten'),
    ).toBe(true);
  });

  it('installs the generate-shiplog skill and points AGENTS.md at it once', async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, 'AGENTS.md'), '# Agents\n\nBe kind.');
    const results = await init(dir);
    expect(results).toContainEqual({ file: 'AGENTS.md', status: 'updated' });
    const skill = await readFile(
      path.join(dir, '.claude', 'skills', 'generate-shiplog', 'SKILL.md'),
      'utf8',
    );
    expect(skill).toMatch(/^---\nname: generate-shiplog\n/);
    const agents = await readFile(path.join(dir, 'AGENTS.md'), 'utf8');
    expect(agents.startsWith('# Agents\n\nBe kind.\n\n## Shiplog')).toBe(true);
    expect(await init(dir)).toContainEqual({ file: 'AGENTS.md', status: 'exists' });
    expect(await readFile(path.join(dir, 'AGENTS.md'), 'utf8')).toBe(agents);
  });

  it('keeps the dogfooded skill in step with the shipped one', async () => {
    const root = path.resolve(import.meta.dirname, '..');
    const shipped = await readFile(
      path.join(root, 'templates', 'skills', 'generate-shiplog', 'SKILL.md'),
      'utf8',
    );
    const local = await readFile(
      path.join(root, '.claude', 'skills', 'generate-shiplog', 'SKILL.md'),
      'utf8',
    );
    expect(local).toBe(shipped);
  });

  it('creates a hand-written entry that validates', async () => {
    const dir = await tempDir();
    const file = await createEntry({
      dir,
      title: 'Dark mode',
      type: 'feature',
      date: '2026-12-01',
    });
    expect(path.basename(file)).toBe('2026-12-01-dark-mode.md');
    expect(await loadEntries(dir)).toHaveLength(1);
    await expect(createEntry({ dir, title: 'Dark mode', date: '2026-12-01' })).rejects.toThrow(
      /already exists/,
    );
    await expect(createEntry({ dir, title: 'X', type: 'shiny' })).rejects.toThrow(/Unknown type/);
  });
});
