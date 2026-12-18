import { ShiplogError } from './errors.js';
import {
  fetchPullRequest,
  fetchPullRequestDiff,
  findPullRequestForCommit,
  listMergedPullRequests,
  upsertPullRequestComment,
} from './github.js';
import { GitLabClient, gitlabOptionsFromEnv } from './gitlab.js';
import type { GhPullRequest } from './pr.js';

export const HOSTS = ['github', 'gitlab'] as const;
export type HostName = (typeof HOSTS)[number];

export const PREVIEW_MARKER = '<!-- shiplog-preview -->';

export interface Host {
  readonly name: HostName;
  readonly prefix: '#' | '!';
  pullRequest(number: number): Promise<GhPullRequest>;
  diff(number: number): Promise<string>;
  listMerged(options: { limit: number; base: string }): Promise<Array<number>>;
  findForCommit(sha: string): Promise<number | undefined>;
  comment(number: number, body: string): Promise<'posted' | 'updated'>;
}

export function hostName(
  requested: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): HostName {
  if (requested === undefined) {
    return env.GITLAB_CI === 'true' ? 'gitlab' : 'github';
  }
  const match = HOSTS.find((name) => name === requested);
  if (!match) {
    throw new ShiplogError(`Unknown host "${requested}"`, [`use one of: ${HOSTS.join(', ')}`]);
  }
  return match;
}

export function githubHost(repo: string | undefined): Host {
  return {
    name: 'github',
    prefix: '#',
    pullRequest: (number) => fetchPullRequest(number, repo),
    diff: (number) => fetchPullRequestDiff(number, repo),
    listMerged: (options) => listMergedPullRequests({ ...options, repo }),
    findForCommit: (sha) => findPullRequestForCommit(sha, repo),
    comment: (number, body) => upsertPullRequestComment(number, body, PREVIEW_MARKER, repo),
  };
}

export function gitlabHost(client: GitLabClient): Host {
  return {
    name: 'gitlab',
    prefix: '!',
    pullRequest: (number) => client.pullRequest(number),
    diff: (number) => client.diff(number),
    listMerged: (options) => client.listMerged(options),
    findForCommit: (sha) => client.findForCommit(sha),
    comment: (number, body) => client.upsertNote(number, body, PREVIEW_MARKER),
  };
}

export function selectHost(options: {
  host?: string | undefined;
  repo?: string | undefined;
  env?: NodeJS.ProcessEnv;
}): Host {
  const env = options.env ?? process.env;
  return hostName(options.host, env) === 'gitlab'
    ? gitlabHost(new GitLabClient(gitlabOptionsFromEnv(options.repo, env)))
    : githubHost(options.repo);
}
