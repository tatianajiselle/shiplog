import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Config } from './config.js';
import { ShiplogError } from './errors.js';
import { listEntryFiles } from './entries.js';
import { parseFrontmatter, serializeFrontmatter } from './frontmatter.js';
import { pullRequestToEntry, toSerializable } from './pr.js';
import type { ConvertOptions, DraftEntry, GhPullRequest } from './pr.js';

export type IngestResult =
  | { readonly status: 'created' | 'updated'; readonly file: string; readonly entry: DraftEntry }
  | { readonly status: 'skipped'; readonly reason: string; readonly file?: string };

export interface IngestOptions extends ConvertOptions {
  readonly force?: boolean;
}

export async function findEntryForPr(dir: string, number: number): Promise<string | undefined> {
  const marker = new RegExp(`-pr-${number}-`);
  for (const file of await listEntryFiles(dir)) {
    if (marker.test(path.basename(file))) {
      return file;
    }
    try {
      const { data } = parseFrontmatter(await readFile(file, 'utf8'), file);
      if (prNumberOf(data) === number) {
        return file;
      }
    } catch (error) {
      if (!(error instanceof ShiplogError)) {
        throw error;
      }
    }
  }
  return undefined;
}

function prNumberOf(data: unknown): number | undefined {
  if (typeof data !== 'object' || data === null || !('pr' in data)) {
    return undefined;
  }
  const pr = data.pr;
  if (typeof pr !== 'object' || pr === null || !('number' in pr)) {
    return undefined;
  }
  return typeof pr.number === 'number' ? pr.number : undefined;
}

export function renderEntryFile(entry: DraftEntry): string {
  return serializeFrontmatter(toSerializable(entry.data), entry.body);
}

export async function ingestPullRequest(
  pr: GhPullRequest,
  config: Config,
  dir: string,
  options: IngestOptions = {},
): Promise<IngestResult> {
  const existing = await findEntryForPr(dir, pr.number);
  if (existing && !options.force) {
    return { status: 'skipped', reason: `already recorded in ${existing}`, file: existing };
  }

  const conversion = pullRequestToEntry(pr, config, options);
  if (conversion.kind === 'skip') {
    return { status: 'skipped', reason: conversion.reason };
  }

  const file = existing ?? path.join(dir, conversion.entry.filename);
  await mkdir(dir, { recursive: true });
  await writeFile(file, renderEntryFile(conversion.entry), 'utf8');
  return { status: existing ? 'updated' : 'created', file, entry: conversion.entry };
}
