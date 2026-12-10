import { access, copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ShiplogError } from './errors.js';
import { serializeFrontmatter } from './frontmatter.js';
import { CHANGE_TYPES, STAGES, frontmatterSchema } from './schema.js';
import type { ChangeType, Stage } from './schema.js';
import { entryFilename } from './slug.js';
import { describeIssues } from './errors.js';

const TEMPLATE_ROOT = new URL('../templates/', import.meta.url);

const SCAFFOLD: ReadonlyArray<{ readonly from: string; readonly to: string }> = [
  { from: 'shiplog.config.json', to: 'shiplog.config.json' },
  { from: 'pull_request_template.md', to: '.github/pull_request_template.md' },
  { from: 'workflows/shiplog.yml', to: '.github/workflows/shiplog.yml' },
  { from: 'workflows/shiplog-preview.yml', to: '.github/workflows/shiplog-preview.yml' },
];

export interface ScaffoldResult {
  readonly file: string;
  readonly status: 'created' | 'exists' | 'overwritten';
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function init(root: string, force = false): Promise<Array<ScaffoldResult>> {
  const results: Array<ScaffoldResult> = [];
  for (const { from, to } of SCAFFOLD) {
    const target = path.join(root, to);
    const present = await exists(target);
    if (present && !force) {
      results.push({ file: to, status: 'exists' });
      continue;
    }
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(new URL(from, TEMPLATE_ROOT), target);
    results.push({ file: to, status: present ? 'overwritten' : 'created' });
  }
  const keep = path.join(root, 'changelog', 'media', '.gitkeep');
  if (await exists(keep)) {
    results.push({ file: 'changelog/media/.gitkeep', status: 'exists' });
  } else {
    await mkdir(path.dirname(keep), { recursive: true });
    await writeFile(keep, '');
    results.push({ file: 'changelog/media/.gitkeep', status: 'created' });
  }
  return results;
}

export interface NewEntryOptions {
  readonly dir: string;
  readonly title: string;
  readonly type?: string | undefined;
  readonly stage?: string | undefined;
  readonly date?: string | undefined;
}

export async function createEntry(options: NewEntryOptions): Promise<string> {
  const type = (options.type ?? 'improvement') as ChangeType;
  if (!CHANGE_TYPES.includes(type)) {
    throw new ShiplogError(`Unknown type "${options.type ?? ''}"`, [
      `use one of: ${CHANGE_TYPES.join(', ')}`,
    ]);
  }
  if (options.stage !== undefined && !STAGES.includes(options.stage as Stage)) {
    throw new ShiplogError(`Unknown stage "${options.stage}"`, [
      `use one of: ${STAGES.join(', ')}`,
    ]);
  }
  const date = options.date ?? new Date().toISOString().slice(0, 10);
  const data = {
    title: options.title,
    date,
    type,
    ...(options.stage ? { stage: options.stage } : {}),
    summary: 'One sentence on the outcome this change creates, and for whom.',
  };
  const result = frontmatterSchema.safeParse(data);
  if (!result.success) {
    throw new ShiplogError('Invalid entry', describeIssues(result.error));
  }
  const file = path.join(options.dir, entryFilename(date, options.title));
  if (await exists(file)) {
    throw new ShiplogError(`${file} already exists`);
  }
  await mkdir(options.dir, { recursive: true });
  await writeFile(
    file,
    serializeFrontmatter(data, '## Intent\n\nWhy does this exist?\n\n## What changed\n\n- '),
    'utf8',
  );
  return file;
}
