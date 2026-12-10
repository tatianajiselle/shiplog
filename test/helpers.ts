import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach } from 'vitest';
import { parseConfig } from '../src/config.js';
import type { ConfigInput } from '../src/config.js';
import { parsePullRequest } from '../src/pr.js';
import type { GhPullRequest } from '../src/pr.js';

const temps: Array<string> = [];

afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

export async function tempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'shiplog-test-'));
  temps.push(dir);
  return dir;
}

export function config(input: ConfigInput = {}) {
  return parseConfig(input);
}

export function pr(overrides: Record<string, unknown> = {}): GhPullRequest {
  return parsePullRequest({
    number: 42,
    title: 'feat(search): instant results while typing',
    body: '',
    url: 'https://github.com/acme/orbit/pull/42',
    mergedAt: '2026-12-02T18:04:11Z',
    mergeCommit: { oid: '9f8e7d6c5b4a39281706f5e4d3c2b1a098765432' },
    author: { login: 'juno-hale', is_bot: false },
    labels: [],
    files: [],
    ...overrides,
  });
}
