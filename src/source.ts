import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { isNotFound } from './config.js';
import { describeIssues, ShiplogError } from './errors.js';
import { parseFrontmatter } from './frontmatter.js';
import { parseDirectives } from './pr.js';
import type { GhPullRequest } from './pr.js';

export const SOURCE_DIR = '.shiplog';
const SOURCE_FILE = /^\.shiplog\/[^/]+\.md$/;

export type EntrySource =
  | { readonly kind: 'file'; readonly path: string; readonly text: string }
  | { readonly kind: 'draft'; readonly text: string }
  | { readonly kind: 'title' };

const listOrString = z.union([z.string(), z.array(z.string())]);

const sourceHeaderSchema = z.strictObject({
  type: z.string().optional(),
  stage: z.string().optional(),
  audience: listOrString.optional(),
  tags: listOrString.optional(),
  title: z.string().optional(),
  summary: z.string().optional(),
  skip: z.boolean().optional(),
});

export function isSourceFile(file: string): boolean {
  return SOURCE_FILE.test(file);
}

export function sourceFileFor(branch: string): string {
  const name = branch
    .replaceAll(/[^\w.-]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')
    .toLowerCase();
  return `${SOURCE_DIR}/${name || 'entry'}.md`;
}

export function sourceToBody(text: string, file: string): string {
  const trimmed = text.replace(/^\uFEFF/, '');
  if (!/^---\r?\n/.test(trimmed)) {
    return trimmed;
  }
  const { data, body } = parseFrontmatter(trimmed, file);
  const result = sourceHeaderSchema.safeParse(data ?? {});
  if (!result.success) {
    throw new ShiplogError(`${file}: invalid header`, describeIssues(result.error));
  }
  const lines = Object.entries(result.data).flatMap(([key, value]) => {
    if (value === undefined) {
      return [];
    }
    const text = Array.isArray(value) ? value.join(', ') : String(value);
    return text ? [`${key}: ${text}`] : [];
  });
  return lines.length > 0 ? `${body}\n\n## Changelog\n\n${lines.join('\n')}` : body;
}

export async function resolveSource(
  pr: GhPullRequest,
  root: string,
  draft?: string,
): Promise<EntrySource> {
  const candidates = pr.files
    .map((file) => file.path)
    .filter(isSourceFile)
    .sort();
  for (const file of candidates) {
    try {
      return { kind: 'file', path: file, text: await readFile(path.join(root, file), 'utf8') };
    } catch (error) {
      if (!isNotFound(error)) {
        throw error;
      }
    }
  }
  if (draft?.trim()) {
    return { kind: 'draft', text: draft };
  }
  return { kind: 'title' };
}

export function applySource(pr: GhPullRequest, source: EntrySource): GhPullRequest {
  const body =
    source.kind === 'title'
      ? ''
      : sourceToBody(source.text, source.kind === 'file' ? source.path : 'Claude draft');
  return { ...pr, body, files: pr.files.filter((file) => !isSourceFile(file.path)) };
}

export async function checkSourceFiles(root: string): Promise<Array<string>> {
  let names: Array<string>;
  try {
    names = await readdir(path.join(root, SOURCE_DIR));
  } catch (error) {
    if (isNotFound(error)) {
      return [];
    }
    throw error;
  }
  const problems: Array<string> = [];
  for (const name of names.filter((item) => item.endsWith('.md')).sort()) {
    const file = `${SOURCE_DIR}/${name}`;
    try {
      const body = sourceToBody(await readFile(path.join(root, file), 'utf8'), file);
      const changelog = /^## Changelog\s*$([\s\S]*)/im.exec(body)?.[1] ?? '';
      for (const warning of parseDirectives(changelog).warnings) {
        problems.push(`${file}: ${warning}`);
      }
    } catch (error) {
      if (!(error instanceof ShiplogError)) {
        throw error;
      }
      problems.push(error.format());
    }
  }
  return problems;
}
