import { z } from 'zod';
import { describeIssues, ShiplogError } from './errors.js';
import { parsePullRequest } from './pr.js';
import type { GhPullRequest } from './pr.js';

export interface GitLabOptions {
  readonly api: string;
  readonly project: string;
  readonly token?: string | undefined;
  readonly tokenHeader?: 'PRIVATE-TOKEN' | 'JOB-TOKEN';
  readonly fetch?: typeof fetch;
}

export function gitlabOptionsFromEnv(
  project: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): GitLabOptions {
  const resolved = project ?? env.CI_PROJECT_ID;
  if (!resolved) {
    throw new ShiplogError('No GitLab project given', [
      'pass --repo group/name, set "repo" in shiplog.config.json, or run in GitLab CI',
    ]);
  }
  const api =
    env.CI_API_V4_URL ?? `${(env.GITLAB_URL ?? 'https://gitlab.com').replace(/\/+$/, '')}/api/v4`;
  if (env.GITLAB_TOKEN) {
    return { api, project: resolved, token: env.GITLAB_TOKEN, tokenHeader: 'PRIVATE-TOKEN' };
  }
  if (env.CI_JOB_TOKEN) {
    return { api, project: resolved, token: env.CI_JOB_TOKEN, tokenHeader: 'JOB-TOKEN' };
  }
  return { api, project: resolved };
}

const mergeRequestSchema = z.object({
  iid: z.number().int().positive(),
  title: z.string(),
  web_url: z.url(),
  state: z.string(),
  merged_at: z.string().nullish(),
  merge_commit_sha: z.string().nullish(),
  squash_commit_sha: z.string().nullish(),
  author: z.object({ username: z.string() }).nullish(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string() })])).default([]),
});

const diffSchema = z.object({
  old_path: z.string(),
  new_path: z.string(),
  diff: z.string().default(''),
  deleted_file: z.boolean().default(false),
});

const noteSchema = z.object({
  id: z.number().int(),
  body: z.string(),
  system: z.boolean().default(false),
  author: z.object({ id: z.number().int() }).nullish(),
});

const userSchema = z.object({ id: z.number().int() });

export type GitLabMergeRequest = z.output<typeof mergeRequestSchema>;
export type GitLabDiff = z.output<typeof diffSchema>;

const BOT_USERNAMES = [/^(project|group)_\d+_bot(_\w+)?$/, /[-_]bot$/, /\[bot\]$/];

export function isBotUsername(username: string): boolean {
  return BOT_USERNAMES.some((pattern) => pattern.test(username));
}

export function countDiffLines(diff: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  let inHunk = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@')) {
      inHunk = true;
    } else if (inHunk && line.startsWith('+')) {
      additions++;
    } else if (inHunk && line.startsWith('-')) {
      deletions++;
    }
  }
  return { additions, deletions };
}

export function mergeRequestToPullRequest(
  mr: GitLabMergeRequest,
  diffs: ReadonlyArray<GitLabDiff>,
): GhPullRequest {
  const commit = mr.merge_commit_sha ?? mr.squash_commit_sha;
  return parsePullRequest(
    {
      number: mr.iid,
      title: mr.title,
      url: mr.web_url,
      mergedAt: mr.state === 'merged' ? (mr.merged_at ?? null) : null,
      mergeCommit: commit ? { oid: commit } : null,
      author: mr.author
        ? { login: mr.author.username, is_bot: isBotUsername(mr.author.username) }
        : null,
      labels: mr.labels.map((label) => ({ name: typeof label === 'string' ? label : label.name })),
      files: diffs.map((file) => ({
        path: file.deleted_file ? file.old_path : file.new_path,
        ...countDiffLines(file.diff),
      })),
    },
    `merge request !${mr.iid}`,
  );
}

export function unifiedDiff(diffs: ReadonlyArray<GitLabDiff>): string {
  return diffs
    .map((file) => {
      const body = file.diff.endsWith('\n') || file.diff === '' ? file.diff : `${file.diff}\n`;
      return `diff --git a/${file.old_path} b/${file.new_path}\n--- a/${file.old_path}\n+++ b/${file.new_path}\n${body}`;
    })
    .join('');
}

export class GitLabClient {
  readonly #options: GitLabOptions;
  readonly #fetch: typeof fetch;

  constructor(options: GitLabOptions) {
    this.#options = options;
    this.#fetch = options.fetch ?? fetch;
  }

  #url(route: string, query: Record<string, string> = {}): string {
    const project = encodeURIComponent(this.#options.project);
    const url = new URL(
      `${this.#options.api.replace(/\/+$/, '')}/${route.replace('{project}', `projects/${project}`)}`,
    );
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
    return url.toString();
  }

  async #request(
    method: string,
    route: string,
    options: { query?: Record<string, string>; body?: unknown } = {},
  ): Promise<{ data: unknown; headers: Headers }> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (this.#options.token) {
      headers[this.#options.tokenHeader ?? 'PRIVATE-TOKEN'] = this.#options.token;
    }
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
    }
    const label = `GitLab ${method} ${route.replace('{project}', this.#options.project)}`;
    let response: Response;
    try {
      response = await this.#fetch(this.#url(route, options.query), {
        method,
        headers,
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      });
    } catch (error) {
      throw new ShiplogError(`${label} failed`, [
        error instanceof Error ? error.message : String(error),
      ]);
    }
    if (!response.ok) {
      const text = (await response.text()).slice(0, 500);
      const hints = [`HTTP ${String(response.status)}${text ? `: ${text}` : ''}`];
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        hints.push(
          'set GITLAB_TOKEN to an access token with the api scope that can read the project',
        );
      }
      throw new ShiplogError(`${label} failed`, hints);
    }
    return { data: await response.json(), headers: response.headers };
  }

  async #list<T>(
    route: string,
    schema: z.ZodType<T>,
    query: Record<string, string> = {},
    limit = Number.POSITIVE_INFINITY,
  ): Promise<Array<T>> {
    const items: Array<T> = [];
    let page = '1';
    while (page && items.length < limit) {
      const { data, headers } = await this.#request('GET', route, {
        query: { per_page: '100', ...query, page },
      });
      const result = z.array(schema).safeParse(data);
      if (!result.success) {
        throw new ShiplogError(`GitLab ${route}: unexpected JSON`, describeIssues(result.error));
      }
      items.push(...result.data);
      page = headers.get('x-next-page') ?? '';
    }
    return items.slice(0, limit);
  }

  async mergeRequest(iid: number): Promise<GitLabMergeRequest> {
    const { data } = await this.#request('GET', `{project}/merge_requests/${String(iid)}`);
    const result = mergeRequestSchema.safeParse(data);
    if (!result.success) {
      throw new ShiplogError(
        `merge request !${iid}: unexpected JSON`,
        describeIssues(result.error),
      );
    }
    return result.data;
  }

  async diffs(iid: number): Promise<Array<GitLabDiff>> {
    return this.#list(`{project}/merge_requests/${String(iid)}/diffs`, diffSchema);
  }

  async pullRequest(iid: number): Promise<GhPullRequest> {
    const [mr, diffs] = await Promise.all([this.mergeRequest(iid), this.diffs(iid)]);
    return mergeRequestToPullRequest(mr, diffs);
  }

  async diff(iid: number): Promise<string> {
    return unifiedDiff(await this.diffs(iid));
  }

  async listMerged(options: { limit: number; base: string }): Promise<Array<number>> {
    const items = await this.#list(
      '{project}/merge_requests',
      mergeRequestSchema,
      { state: 'merged', target_branch: options.base, order_by: 'updated_at', sort: 'desc' },
      options.limit,
    );
    return items.map((item) => item.iid).sort((a, b) => a - b);
  }

  async findForCommit(sha: string): Promise<number | undefined> {
    const items = await this.#list(
      `{project}/repository/commits/${encodeURIComponent(sha)}/merge_requests`,
      mergeRequestSchema,
    );
    return items.find((item) => item.state === 'merged')?.iid;
  }

  async upsertNote(iid: number, body: string, marker: string): Promise<'posted' | 'updated'> {
    const route = `{project}/merge_requests/${String(iid)}/notes`;
    const me = await this.#request('GET', 'user').then(
      ({ data }) => userSchema.safeParse(data).data?.id,
      () => undefined,
    );
    const notes = me === undefined ? [] : await this.#list(route, noteSchema, { sort: 'asc' });
    const mine = notes.find(
      (note) => !note.system && note.author?.id === me && note.body.startsWith(marker),
    );
    const text = `${marker}\n\n${body}`;
    if (mine) {
      await this.#request('PUT', `${route}/${String(mine.id)}`, { body: { body: text } });
      return 'updated';
    }
    await this.#request('POST', route, { body: { body: text } });
    return 'posted';
  }
}
