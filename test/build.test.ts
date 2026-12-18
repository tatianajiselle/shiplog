import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { BUILD_MARKER, buildSite, normalizeBase } from '../src/build.js';
import { tempDir } from './helpers.js';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const examples = path.join(root, 'examples');
const cli = path.join(root, 'dist', 'cli.js');
const assets = { css: 'body{}', js: 'export {};' };
const run = promisify(execFile);

describe('normalizeBase', () => {
  it('adds slashes and rejects odd characters', () => {
    expect(normalizeBase('')).toBe('/');
    expect(normalizeBase('repo')).toBe('/repo/');
    expect(normalizeBase('/a/b//')).toBe('/a/b/');
    expect(() => normalizeBase('/"><x')).toThrow(/Invalid base path/);
  });
});

describe('buildSite', () => {
  it('builds the example project with media and a marker file', async () => {
    const out = path.join(await tempDir(), 'site');
    const result = await buildSite({ root: examples, out, assets, url: 'https://acme.dev/log/' });
    expect(result.entries).toBeGreaterThanOrEqual(10);
    expect(result.feeds).toBe(true);
    const names = await readdir(out);
    expect(names).toEqual(
      expect.arrayContaining(['index.html', 'assets', 'media', 'entries', BUILD_MARKER]),
    );
    expect(await readFile(path.join(out, 'assets', 'style.css'), 'utf8')).toBe('body{}');
    expect((await readdir(path.join(out, 'media'))).some((name) => name.endsWith('.svg'))).toBe(
      true,
    );
    expect((await readdir(path.join(out, 'media'))).some((name) => name.startsWith('.'))).toBe(
      false,
    );
  });

  it('refuses to copy symbolic links from media into the site', async () => {
    const dir = await tempDir();
    await cp(examples, path.join(dir, 'project'), { recursive: true });
    const secret = path.join(dir, 'secret.txt');
    await writeFile(secret, 'not for publishing');
    await symlink(secret, path.join(dir, 'project', 'changelog', 'media', 'logo.png'));
    await expect(
      buildSite({ root: path.join(dir, 'project'), out: path.join(dir, 'site'), assets }),
    ).rejects.toThrow(/logo\.png is a symbolic link/);
    expect(existsSync(path.join(dir, 'site'))).toBe(false);
    await expect(
      run('node', [cli, 'check', '--root', path.join(dir, 'project')]),
    ).rejects.toMatchObject({ stderr: expect.stringContaining('logo.png is a symbolic link') });
  });

  it('rebuilds over its own output but refuses foreign or dangerous directories', async () => {
    const dir = await tempDir();
    const out = path.join(dir, 'site');
    await buildSite({ root: examples, out, assets });
    await buildSite({ root: examples, out, assets });

    const foreign = path.join(dir, 'precious');
    await mkdir(foreign);
    await writeFile(path.join(foreign, 'keep.txt'), 'x');
    await expect(buildSite({ root: examples, out: foreign, assets })).rejects.toThrow(
      /Refusing to overwrite/,
    );
    expect(existsSync(path.join(foreign, 'keep.txt'))).toBe(true);

    const project = path.join(dir, 'project');
    await cp(examples, project, { recursive: true });
    await expect(buildSite({ root: project, out: dir, assets })).rejects.toThrow(/Refusing/);
    await expect(
      buildSite({ root: project, out: path.join(project, 'changelog'), assets }),
    ).rejects.toThrow(/Refusing/);
  });
});

describe.skipIf(!existsSync(cli))('cli', () => {
  it('prints help and version, and exits 2 on usage errors', async () => {
    expect((await run('node', [cli, '--version'])).stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    expect((await run('node', [cli, '--help'])).stdout).toContain('Commands');
    await expect(run('node', [cli, 'nope'])).rejects.toMatchObject({ code: 2 });
    await expect(run('node', [cli, 'build', '--bogus'])).rejects.toMatchObject({ code: 2 });
  });

  it('runs init, ingest from a file, preview, check and build end to end', async () => {
    const dir = await tempDir();
    await run('node', [cli, 'init', '--root', dir]);
    await mkdir(path.join(dir, '.shiplog'));
    await writeFile(
      path.join(dir, '.shiplog', 'instant-search.md'),
      '---\ntitle: Finding things should feel instant.\nsummary: Results update after each keystroke.\ntype: feature\n---\n\n## What changed\n\n- Typing runs the query.\n',
    );
    const prFile = path.join(dir, 'pr.json');
    await writeFile(
      prFile,
      JSON.stringify({
        number: 5,
        title: 'feat(search): instant results',
        body: 'The description is not read.',
        url: 'https://github.com/acme/orbit/pull/5',
        mergedAt: '2026-12-01T10:00:00Z',
        mergeCommit: { oid: 'abcdef1234567' },
        author: { login: 'juno-hale' },
        labels: [],
        files: [
          { path: 'src/search.ts', additions: 10, deletions: 2 },
          { path: '.shiplog/instant-search.md', additions: 7, deletions: 0 },
        ],
      }),
    );

    const preview = await run('node', [
      cli,
      'preview',
      '--root',
      dir,
      '--file',
      prFile,
      '--strict',
    ]);
    expect(preview.stdout).toContain('**Finding things should feel instant**');

    const ingest = await run('node', [cli, 'ingest', '--root', dir, '--file', prFile]);
    expect(ingest.stdout).toMatch(
      /created .*2026-12-01-pr-5-finding-things-should-feel-instant\.md from \.shiplog\/instant-search\.md/,
    );
    expect((await run('node', [cli, 'ingest', '--root', dir, '--file', prFile])).stdout).toMatch(
      /skipped/,
    );

    const checked = (await run('node', [cli, 'check', '--root', dir])).stdout;
    expect(checked).toContain('1 entries');
    expect(checked).toContain('no broken links');
    const ingested = await readFile(
      path.join(dir, 'changelog', '2026-12-01-pr-5-finding-things-should-feel-instant.md'),
      'utf8',
    );
    expect(ingested).toContain('type: feature');
    expect(ingested).not.toContain('The description is not read');
    expect(ingested).not.toContain('additions: 7');
    const out = path.join(dir, 'site');
    await run('node', [cli, 'build', '--root', dir, '--out', out]);
    expect(await readFile(path.join(out, 'index.html'), 'utf8')).toContain(
      'Finding things should feel instant',
    );

    const entryFile = path.join(
      dir,
      'changelog',
      '2026-12-01-pr-5-finding-things-should-feel-instant.md',
    );
    const original = await readFile(entryFile, 'utf8');
    await writeFile(entryFile, `${original}\n![missing](media/missing.png)\n`);
    const failure = await run('node', [cli, 'check', '--root', dir]).then(
      () => undefined,
      (error: unknown) => error as { code: number; stderr: string },
    );
    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toContain('broken link "/media/missing.png"');
    await writeFile(entryFile, original);

    await writeFile(path.join(dir, 'changelog', 'broken.md'), '---\ntitle: x\n---\n');
    await expect(run('node', [cli, 'check', '--root', dir])).rejects.toMatchObject({ code: 1 });
  });

  it('drafts an entry with Claude and ingests it', async () => {
    const dir = await tempDir();
    const fake = path.join(dir, 'claude.mjs');
    const script = String.raw`#!/usr/bin/env node
let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  if (!input.includes('<diff>\n+typed\n</diff>')) process.exit(3);
  process.stdout.write('Sure.\n\n---\ntitle: Typing finds things.\nsummary: Results show as you type.\ntype: feature\n---\n');
});
`;
    await writeFile(fake, script, { mode: 0o755 });
    const prFile = path.join(dir, 'pr.json');
    const diffFile = path.join(dir, 'pr.diff');
    const draft = path.join(dir, 'draft.md');
    await writeFile(diffFile, '+typed\n');
    await writeFile(
      prFile,
      JSON.stringify({
        number: 8,
        title: 'Search tweaks',
        url: 'https://github.com/acme/orbit/pull/8',
        mergedAt: '2026-12-03T10:00:00Z',
        files: [{ path: 'src/search.ts', additions: 1, deletions: 0 }],
      }),
    );
    const env = { ...process.env, SHIPLOG_CLAUDE: fake };
    const args = ['draft', '--root', dir, '--file', prFile, '--diff', diffFile];
    const drafted = await run('node', [cli, ...args, '--out', draft], { env });
    expect(drafted.stdout).toContain('wrote');
    const preview = await run('node', [
      cli,
      'preview',
      '--root',
      dir,
      '--file',
      prFile,
      '--draft',
      draft,
      '--strict',
    ]);
    expect(preview.stdout).toContain('**Typing finds things** · `feature`');

    const withFile = JSON.stringify({
      ...JSON.parse(await readFile(prFile, 'utf8')),
      files: [{ path: '.shiplog/x.md', additions: 1, deletions: 0 }],
    });
    await writeFile(prFile, withFile);
    const skipped = await run('node', [cli, ...args], { env });
    expect(skipped.stdout).toBe('');
    expect(skipped.stderr).toContain('adds .shiplog/x.md');
  });

  it('fails preview --strict when there is no entry file', async () => {
    const dir = await tempDir();
    const prFile = path.join(dir, 'pr.json');
    await writeFile(
      prFile,
      JSON.stringify({
        number: 6,
        title: 'Update stuff',
        url: 'https://github.com/acme/orbit/pull/6',
        mergedAt: null,
      }),
    );
    await expect(
      run('node', [cli, 'preview', '--root', dir, '--file', prFile, '--strict']),
    ).rejects.toMatchObject({ code: 1 });
  });
});
