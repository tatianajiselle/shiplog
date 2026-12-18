import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { isNotFound } from './config.js';
import { describeIssues, ShiplogError } from './errors.js';
import { parseFrontmatter } from './frontmatter.js';
import type { GhPullRequest } from './pr.js';
import { takeSection } from './markdown-parts.js';
import { AUDIENCES, CHANGE_TYPES, STAGES, tag } from './schema.js';
import type { Visual } from './schema.js';
import { parseVisuals } from './visuals.js';

export const SOURCE_DIR = '.shiplog';
const SOURCE_FILE = /^\.shiplog\/[^/]+\.md$/;
export const TITLE_MAX = 120;
const SENTENCE_BREAK = /[.!?]\s+\S/;
const VISUALS_HEADINGS = ['visuals', 'screenshots', 'before after'];

const list = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (value) =>
      typeof value === 'string'
        ? value
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
        : value,
    z.array(item),
  );

export const sourceHeaderSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1)
      .max(TITLE_MAX)
      .refine((value) => !SENTENCE_BREAK.test(value), 'must be one sentence')
      .transform((value) => value.replace(/\.$/, ''))
      .optional(),
    summary: z.string().trim().min(1).max(280).optional(),
    type: z.enum(CHANGE_TYPES).optional(),
    stage: z.enum(STAGES).optional(),
    audience: list(z.enum(AUDIENCES)).optional(),
    tags: list(tag).optional(),
    skip: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.skip) {
      return;
    }
    for (const key of ['title', 'summary'] as const) {
      if (!value[key]) {
        ctx.addIssue({ code: 'custom', path: [key], message: 'is required' });
      }
    }
  });

export type SourceHeader = z.output<typeof sourceHeaderSchema>;

export type WrittenEntry =
  | { readonly skip: true }
  | {
      readonly skip: false;
      readonly header: SourceHeader;
      readonly body: string;
      readonly visuals: ReadonlyArray<Visual>;
    };

export type EntrySource =
  | { readonly kind: 'file'; readonly path: string; readonly entry: WrittenEntry }
  | { readonly kind: 'draft'; readonly entry: WrittenEntry }
  | { readonly kind: 'title' };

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

export function parseWrittenEntry(text: string, file: string): WrittenEntry {
  const { data, body } = parseFrontmatter(text, file);
  const result = sourceHeaderSchema.safeParse(data ?? {});
  if (!result.success) {
    throw new ShiplogError(`${file}: invalid header`, describeIssues(result.error));
  }
  if (result.data.skip) {
    return { skip: true };
  }
  const { content, rest } = takeSection(body, VISUALS_HEADINGS);
  return { skip: false, header: result.data, body: rest, visuals: parseVisuals(content) };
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
    let text: string;
    try {
      text = await readFile(path.join(root, file), 'utf8');
    } catch (error) {
      if (isNotFound(error)) {
        continue;
      }
      throw error;
    }
    return { kind: 'file', path: file, entry: parseWrittenEntry(text, file) };
  }
  if (draft?.trim()) {
    return { kind: 'draft', entry: parseWrittenEntry(draft, 'Claude draft') };
  }
  return { kind: 'title' };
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
      parseWrittenEntry(await readFile(path.join(root, file), 'utf8'), file);
    } catch (error) {
      if (!(error instanceof ShiplogError)) {
        throw error;
      }
      problems.push(error.format());
    }
  }
  return problems;
}
