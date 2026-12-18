import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ShiplogError } from './errors.js';
import { GH_PR_FIELDS, parsePullRequest } from './pr.js';
import type { GhPullRequest } from './pr.js';

const run = promisify(execFile);
const MAX_BUFFER = 64 * 1024 * 1024;

export type Runner = (args: ReadonlyArray<string>) => Promise<string>;

export const ghRunner: Runner = async (args) => {
  try {
    const { stdout } = await run('gh', [...args], { maxBuffer: MAX_BUFFER, encoding: 'utf8' });
    return stdout;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new ShiplogError('The GitHub CLI (gh) is not installed', [
        'install it from https://cli.github.com and run `gh auth login`, or pass --file',
      ]);
    }
    const stderr =
      error instanceof Error && 'stderr' in error && typeof error.stderr === 'string'
        ? error.stderr.trim()
        : String(error);
    throw new ShiplogError(`gh ${args.slice(0, 2).join(' ')} failed`, [stderr]);
  }
};

function repoArgs(repo: string | undefined): Array<string> {
  return repo ? ['--repo', repo] : [];
}

export async function fetchPullRequest(
  number: number,
  repo: string | undefined,
  runner: Runner = ghRunner,
): Promise<GhPullRequest> {
  const stdout = await runner([
    'pr',
    'view',
    String(number),
    '--json',
    GH_PR_FIELDS.join(','),
    ...repoArgs(repo),
  ]);
  return parsePullRequest(JSON.parse(stdout), `PR #${number}`);
}

export async function fetchPullRequestDiff(
  number: number,
  repo: string | undefined,
  runner: Runner = ghRunner,
): Promise<string> {
  return runner(['pr', 'diff', String(number), ...repoArgs(repo)]);
}

export async function listMergedPullRequests(
  options: { limit: number; base: string; repo?: string | undefined },
  runner: Runner = ghRunner,
): Promise<Array<number>> {
  const stdout = await runner([
    'pr',
    'list',
    '--state',
    'merged',
    '--base',
    options.base,
    '--limit',
    String(options.limit),
    '--json',
    'number',
    ...repoArgs(options.repo),
  ]);
  const parsed = JSON.parse(stdout) as unknown;
  if (!Array.isArray(parsed)) {
    throw new ShiplogError('gh pr list returned unexpected JSON');
  }
  return parsed
    .map((item: unknown) =>
      typeof item === 'object' && item !== null && 'number' in item
        ? Number(item.number)
        : Number.NaN,
    )
    .filter((value) => Number.isInteger(value) && value > 0)
    .sort((a, b) => a - b);
}

function apiRepo(repo: string | undefined): string {
  return repo ?? '{owner}/{repo}';
}

export async function findPullRequestForCommit(
  sha: string,
  repo: string | undefined,
  runner: Runner = ghRunner,
): Promise<number | undefined> {
  const stdout = await runner([
    'api',
    `repos/${apiRepo(repo)}/commits/${sha}/pulls`,
    '--jq',
    '[.[] | select(.merged_at != null)][0].number // empty',
  ]);
  const number = Number(stdout.trim());
  return Number.isInteger(number) && number > 0 ? number : undefined;
}

export async function upsertPullRequestComment(
  number: number,
  body: string,
  marker: string,
  repo: string | undefined,
  runner: Runner = ghRunner,
): Promise<'posted' | 'updated'> {
  const base = `repos/${apiRepo(repo)}/issues`;
  const ids = await runner([
    'api',
    '--paginate',
    `${base}/${String(number)}/comments`,
    '--jq',
    `.[] | select(.user.type == "Bot" and (.body | startswith(${JSON.stringify(marker)}))) | .id`,
  ]);
  const id = ids.trim().split('\n')[0];
  const text = `${marker}\n\n${body}`;
  if (id) {
    await runner(['api', '-X', 'PATCH', `${base}/comments/${id}`, '-f', `body=${text}`]);
    return 'updated';
  }
  await runner(['api', '-X', 'POST', `${base}/${String(number)}/comments`, '-f', `body=${text}`]);
  return 'posted';
}
