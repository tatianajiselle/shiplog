import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  countDiffLines,
  GitLabClient,
  gitlabOptionsFromEnv,
  isBotUsername,
  unifiedDiff,
} from '../src/gitlab.js';
import { ShiplogError } from '../src/errors.js';
import { hostName } from '../src/host.js';
import { pullRequestRef } from '../src/schema.js';
import { init } from '../src/scaffold.js';
import { tempDir } from './helpers.js';

const cli = path.resolve(fileURLToPath(new URL('../dist/cli.js', import.meta.url)));
const run = promisify(execFile);
const PROJECT = '/api/v4/projects/acme%2Forbit';

const state = { requests: [] as Array<string> };

const mergeRequest = {
  iid: 3,
  title: 'feat: search as you type',
  web_url: 'https://gitlab.example/acme/orbit/-/merge_requests/3',
  state: 'merged',
  merged_at: '2026-12-03T10:00:00Z',
  merge_commit_sha: null,
  squash_commit_sha: 'abc1234def',
  author: { username: 'ada' },
  labels: ['ui'],
};

const diffPages = [
  [
    {
      old_path: 'src/search.ts',
      new_path: 'src/search.ts',
      diff: '@@ -1,2 +1,3 @@\n keep\n-old\n+new\n+more\n',
    },
  ],
  [
    {
      old_path: 'src/gone.ts',
      new_path: 'src/gone.ts',
      diff: '@@ -1 +0,0 @@\n-x\n',
      deleted_file: true,
    },
  ],
];

function route(method: string, url: URL): { status?: number; data: unknown; next?: string } {
  const page = Number(url.searchParams.get('page') ?? '1');
  const key = `${method} ${url.pathname}`;
  switch (key) {
    case `GET ${PROJECT}/merge_requests/3`:
      return { data: mergeRequest };
    case `GET ${PROJECT}/merge_requests/3/diffs`:
      return {
        data: diffPages[page - 1] ?? [],
        ...(page < diffPages.length ? { next: String(page + 1) } : {}),
      };
    case `GET ${PROJECT}/repository/commits/abc1234def/merge_requests`:
      return { data: [{ ...mergeRequest, iid: 2, state: 'opened' }, mergeRequest] };
    case `GET ${PROJECT}/repository/commits/feed0000/merge_requests`:
      return { data: [] };
    case `GET ${PROJECT}/merge_requests`:
      return { data: [{ ...mergeRequest, iid: 5 }, mergeRequest] };
    default:
      return { status: 404, data: { message: '404 Not Found' } };
  }
}

let server: Server;
let api = '';

beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    state.requests.push(`${request.method ?? ''} ${url.pathname}${url.search}`);
    const send = (status: number, data: unknown, next = '') => {
      response.writeHead(status, {
        'content-type': 'application/json',
        ...(next ? { 'x-next-page': next } : {}),
      });
      response.end(JSON.stringify(data));
    };
    if (request.headers['private-token'] !== 'secret') {
      send(401, { message: '401 Unauthorized' });
      return;
    }
    const result = route(request.method ?? 'GET', url);
    send(result.status ?? 200, result.data, result.next);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  api = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}/api/v4`;
});

afterAll(async () => {
  await new Promise((resolve) => {
    server.close(resolve);
  });
});

beforeEach(() => {
  state.requests = [];
});

const client = () => new GitLabClient({ api, project: 'acme/orbit', token: 'secret' });

describe('GitLabClient', () => {
  it('reads a merge request as a pull request, across diff pages', async () => {
    const pr = await client().pullRequest(3);
    expect(pr).toMatchObject({
      number: 3,
      title: 'feat: search as you type',
      url: 'https://gitlab.example/acme/orbit/-/merge_requests/3',
      mergedAt: '2026-12-03T10:00:00Z',
      mergeCommit: { oid: 'abc1234def' },
      author: { login: 'ada', is_bot: false },
      labels: [{ name: 'ui' }],
      files: [
        { path: 'src/search.ts', additions: 2, deletions: 1 },
        { path: 'src/gone.ts', additions: 0, deletions: 1 },
      ],
    });
    expect(state.requests.filter((line) => line.includes('/diffs'))).toHaveLength(2);
  });

  it('finds the merged merge request for a commit', async () => {
    expect(await client().findForCommit('abc1234def')).toBe(3);
    expect(await client().findForCommit('feed0000')).toBeUndefined();
  });

  it('lists merged merge requests in order', async () => {
    expect(await client().listMerged({ limit: 10, base: 'main' })).toEqual([3, 5]);
    expect(state.requests.at(-1)).toContain('state=merged');
    expect(state.requests.at(-1)).toContain('target_branch=main');
  });

  it('explains a refused token', async () => {
    const anonymous = new GitLabClient({ api, project: 'acme/orbit' });
    const error = await anonymous.mergeRequest(3).catch((error_: unknown) => error_);
    expect(error).toBeInstanceOf(ShiplogError);
    expect((error as ShiplogError).format()).toMatch(/HTTP 401[\s\S]*GITLAB_PUBLISH_TOKEN/);
  });
});

describe('GitLab helpers', () => {
  it('counts diff lines inside hunks only', () => {
    expect(countDiffLines('--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n-a\n+b\n+c\n')).toEqual({
      additions: 2,
      deletions: 1,
    });
  });

  it('spots bot accounts', () => {
    expect(isBotUsername('project_12_bot_3f2a')).toBe(true);
    expect(isBotUsername('renovate-bot')).toBe(true);
    expect(isBotUsername('abbot')).toBe(false);
  });

  it('rebuilds a unified diff', () => {
    expect(
      unifiedDiff([
        { old_path: 'a', new_path: 'b', diff: '@@ -1 +1 @@\n-x\n+y', deleted_file: false },
      ]),
    ).toBe('diff --git a/a b/b\n--- a/a\n+++ b/b\n@@ -1 +1 @@\n-x\n+y\n');
  });

  it('reads options from GitLab CI variables', () => {
    expect(
      gitlabOptionsFromEnv(undefined, {
        CI_PROJECT_ID: '42',
        CI_API_V4_URL: 'https://git.acme/api/v4',
        CI_JOB_TOKEN: 'job',
      }),
    ).toEqual({
      api: 'https://git.acme/api/v4',
      project: '42',
      token: 'job',
      tokenHeader: 'JOB-TOKEN',
    });
    expect(
      gitlabOptionsFromEnv('acme/orbit', { GITLAB_PUBLISH_TOKEN: 'pat', CI_JOB_TOKEN: 'job' }),
    ).toEqual({
      api: 'https://gitlab.com/api/v4',
      project: 'acme/orbit',
      token: 'pat',
      tokenHeader: 'PRIVATE-TOKEN',
    });
    expect(() => gitlabOptionsFromEnv(undefined, {})).toThrow(/No GitLab project/);
  });

  it('picks the host from the flag or GitLab CI', () => {
    expect(hostName(undefined, {})).toBe('github');
    expect(hostName(undefined, { GITLAB_CI: 'true' })).toBe('gitlab');
    expect(hostName('github', { GITLAB_CI: 'true' })).toBe('github');
    expect(() => hostName('bitbucket', {})).toThrow(/Unknown host/);
  });

  it('writes merge requests as !N and pull requests as #N', () => {
    expect(pullRequestRef({ number: 3, url: mergeRequest.web_url })).toBe('!3');
    expect(pullRequestRef({ number: 3, url: 'https://github.com/acme/orbit/pull/3' })).toBe('#3');
  });
});

describe('shiplog on GitLab', () => {
  const env = () => ({
    ...process.env,
    CI_API_V4_URL: api,
    GITLAB_PUBLISH_TOKEN: 'secret',
    GITLAB_CI: 'true',
  });

  it('ingests the merge request for a commit and skips a commit without one', async () => {
    const dir = await tempDir();
    const entries = path.join(dir, 'changelog');
    const args = ['ingest', '--root', dir, '--entries', entries, '--repo', 'acme/orbit'];
    const ingested = await run('node', [cli, ...args, '--commit', 'abc1234def'], { env: env() });
    expect(ingested.stdout).toContain('from the pull request title');
    const [file] = await readdir(entries);
    const text = await readFile(path.join(entries, file ?? ''), 'utf8');
    expect(text).toContain('title: Search as you type');
    expect(text).toContain('url: https://gitlab.example/acme/orbit/-/merge_requests/3');
    const skipped = await run('node', [cli, ...args, '--commit', 'feed0000'], { env: env() });
    expect(skipped.stdout).toContain('no merged pull request for commit feed0000');
  });

  it('drafts from the merge request diff', async () => {
    const dir = await tempDir();
    const fake = path.join(dir, 'claude.mjs');
    const script = String.raw`#!/usr/bin/env node
let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', () => {
  if (!input.includes('+++ b/src/search.ts\n@@ -1,2 +1,3 @@')) process.exit(3);
  process.stdout.write('---\ntitle: Results show as you type.\nsummary: Search no longer waits for Enter.\ntype: feature\n---\n');
});
`;
    await writeFile(fake, script, { mode: 0o755 });
    const out = path.join(dir, 'draft.md');
    const result = await run(
      'node',
      [cli, 'draft', '--root', dir, '--repo', 'acme/orbit', '--commit', 'abc1234def', '--out', out],
      { env: { ...env(), SHIPLOG_CLAUDE: fake } },
    );
    expect(result.stdout).toContain('for !3');
    expect(await readFile(out, 'utf8')).toContain('title: Results show as you type.');
  });
});

describe('init --gitlab', () => {
  it('writes the GitLab CI file and includes it', async () => {
    const dir = await tempDir();
    const results = await init(dir, { ci: 'gitlab' });
    expect(results).toContainEqual({ file: '.gitlab/shiplog.yml', status: 'created' });
    expect(results).toContainEqual({ file: '.gitlab-ci.yml', status: 'created' });
    expect(results.some((result) => result.file.startsWith('.github/'))).toBe(false);
    expect(await readFile(path.join(dir, '.gitlab-ci.yml'), 'utf8')).toContain(
      'local: .gitlab/shiplog.yml',
    );
    expect(await readFile(path.join(dir, '.gitlab', 'shiplog.yml'), 'utf8')).toContain('pages:');
  });

  it('asks for the include when .gitlab-ci.yml already exists', async () => {
    const dir = await tempDir();
    await writeFile(path.join(dir, '.gitlab-ci.yml'), 'test:\n  script: [make]\n');
    const results = await init(dir, { ci: 'gitlab' });
    expect(results).toContainEqual({
      file: '.gitlab-ci.yml',
      status: 'exists',
      note: 'add "- local: .gitlab/shiplog.yml" under include:',
    });
  });
});
