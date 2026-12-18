import { access, appendFile, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ShiplogError } from './errors.js';
import { serializeFrontmatter } from './frontmatter.js';
import { CHANGE_TYPES, STAGES, frontmatterSchema } from './schema.js';
import { entryFilename } from './slug.js';
import { describeIssues } from './errors.js';

const TEMPLATE_ROOT = new URL('../templates/', import.meta.url);

const SCAFFOLD: ReadonlyArray<{ readonly from: string; readonly to: string }> = [
  { from: 'shiplog.config.json', to: 'shiplog.config.json' },
  { from: 'pull_request_template.md', to: '.github/pull_request_template.md' },
  { from: 'workflows/shiplog.yml', to: '.github/workflows/shiplog.yml' },
  { from: 'workflows/shiplog-preview.yml', to: '.github/workflows/shiplog-preview.yml' },
  {
    from: 'skills/generate-shiplog/SKILL.md',
    to: '.claude/skills/generate-shiplog/SKILL.md',
  },
];

export interface ScaffoldResult {
  readonly file: string;
  readonly status: 'created' | 'exists' | 'overwritten' | 'updated';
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
  results.push(await addAgentsNote(root));
  return results;
}

async function addAgentsNote(root: string): Promise<ScaffoldResult> {
  const file = path.join(root, 'AGENTS.md');
  const note = await readFile(new URL('AGENTS.md', TEMPLATE_ROOT), 'utf8');
  if (!(await exists(file))) {
    await writeFile(file, note);
    return { file: 'AGENTS.md', status: 'created' };
  }
  const current = await readFile(file, 'utf8');
  if (current.includes('generate-shiplog')) {
    return { file: 'AGENTS.md', status: 'exists' };
  }
  await appendFile(file, `${current.endsWith('\n') ? '' : '\n'}\n${note}`);
  return { file: 'AGENTS.md', status: 'updated' };
}

export interface NewEntryOptions {
  readonly dir: string;
  readonly title: string;
  readonly type?: string | undefined;
  readonly stage?: string | undefined;
  readonly date?: string | undefined;
}

export async function createEntry(options: NewEntryOptions): Promise<string> {
  const requested = options.type ?? 'improvement';
  const type = CHANGE_TYPES.find((candidate) => candidate === requested);
  if (!type) {
    throw new ShiplogError(`Unknown type "${options.type ?? ''}"`, [
      `use one of: ${CHANGE_TYPES.join(', ')}`,
    ]);
  }
  if (options.stage !== undefined && !STAGES.some((stage) => stage === options.stage)) {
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
    serializeFrontmatter(
      data,
      '## Behavior change\n\nWhat behaves differently now?\n\n## What changed\n\n- ',
    ),
    'utf8',
  );
  return file;
}
