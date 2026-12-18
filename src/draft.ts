import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isNotFound } from './config.js';
import { ShiplogError } from './errors.js';
import { parseFrontmatter } from './frontmatter.js';
import type { GhPullRequest } from './pr.js';
import { parseWrittenEntry } from './source.js';

export const SKILL_FILE = '.claude/skills/generate-shiplog/SKILL.md';
const BUNDLED_SKILL = new URL('../templates/skills/generate-shiplog/SKILL.md', import.meta.url);
const DIFF_MAX = 150_000;

export type ClaudeRunner = (prompt: string) => Promise<string>;

export async function loadSkill(root: string): Promise<string> {
  let text: string;
  try {
    text = await readFile(path.join(root, SKILL_FILE), 'utf8');
  } catch (error) {
    if (!isNotFound(error)) {
      throw error;
    }
    text = await readFile(BUNDLED_SKILL, 'utf8');
  }
  return /^---\r?\n/.test(text) ? parseFrontmatter(text, SKILL_FILE).body : text.trim();
}

export function draftPrompt(pr: GhPullRequest, diff: string, skill: string): string {
  const files = pr.files.map(
    (file) => `- ${file.path} (+${String(file.additions)} -${String(file.deletions)})`,
  );
  const clipped =
    diff.length > DIFF_MAX
      ? `${diff.slice(0, DIFF_MAX)}\n[diff cut at ${String(DIFF_MAX)} characters; read the files for the rest]`
      : diff;
  return [
    skill,
    '',
    '## Running in a pipeline',
    '',
    `Write the entry for pull request #${String(pr.number)}, "${pr.title}". This replaces the Steps above: do not write, run or commit anything, and do not ask questions, because nobody will answer. Read files in this checkout when the diff is not enough. Reply with only the entry file, starting with its --- header line.`,
    '',
    'Changed files:',
    ...files,
    '',
    '<diff>',
    clipped.trimEnd(),
    '</diff>',
  ].join('\n');
}

export function extractEntry(output: string): string {
  const lines = output.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === '---');
  if (start === -1) {
    throw new ShiplogError('Claude did not reply with an entry', [output.trim().slice(0, 500)]);
  }
  const text = lines
    .slice(start)
    .join('\n')
    .replace(/\n\s*`{3,}\s*$/, '')
    .trim();
  return `${text}\n`;
}

export async function draftEntry(options: {
  readonly pr: GhPullRequest;
  readonly diff: string;
  readonly skill: string;
  readonly run: ClaudeRunner;
}): Promise<string> {
  const output = await options.run(draftPrompt(options.pr, options.diff, options.skill));
  const text = extractEntry(output);
  parseWrittenEntry(text, 'Claude draft');
  return text;
}

export function claudeRunner(options: {
  readonly command?: string | undefined;
  readonly model?: string | undefined;
  readonly budget?: string | undefined;
  readonly cwd: string;
}): ClaudeRunner {
  const command = options.command ?? 'claude';
  const args = [
    '-p',
    '--tools',
    'Read,Grep,Glob',
    '--output-format',
    'text',
    '--max-budget-usd',
    options.budget ?? '1',
    ...(options.model ? ['--model', options.model] : []),
  ];
  return (prompt) =>
    new Promise((resolve, reject) => {
      const child = spawn(command, args, { cwd: options.cwd, stdio: ['pipe', 'pipe', 'pipe'] });
      const out: Array<Buffer> = [];
      const err: Array<Buffer> = [];
      child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
      child.on('error', (error) => {
        reject(
          'code' in error && error.code === 'ENOENT'
            ? new ShiplogError(`Claude Code (${command}) is not installed`, [
                'install it with `npm install -g @anthropic-ai/claude-code`',
              ])
            : error,
        );
      });
      child.on('close', (code) => {
        if (code === 0) {
          resolve(Buffer.concat(out).toString('utf8'));
          return;
        }
        const detail =
          Buffer.concat(err).toString('utf8').trim() ||
          Buffer.concat(out).toString('utf8').trim() ||
          `exit code ${String(code)}`;
        reject(new ShiplogError('Claude Code failed', [detail.slice(-1000)]));
      });
      child.stdin.end(prompt);
    });
}
