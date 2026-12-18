import { parse, stringify } from 'yaml';
import { ShiplogError } from './errors.js';

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export interface ParsedDocument {
  readonly data: unknown;
  readonly body: string;
}

export function parseFrontmatter(source: string, file: string): ParsedDocument {
  const match = FENCE.exec(source.replace(/^\uFEFF/, ''));
  if (!match) {
    throw new ShiplogError(`${file}: missing YAML frontmatter fenced by --- lines`);
  }
  const [, yamlText = '', body = ''] = match;
  try {
    return { data: parse(yamlText, { schema: 'core' }) as unknown, body: body.trim() };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ShiplogError(`${file}: invalid YAML frontmatter`, [reason]);
  }
}

export function serializeFrontmatter(data: Record<string, unknown>, body: string): string {
  const yamlText = stringify(stripEmpty(data), { lineWidth: 0 }).trimEnd();
  const trimmed = body.trim();
  return `---\n${yamlText}\n---\n${trimmed ? `\n${trimmed}\n` : ''}`;
}

function stripEmpty(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => {
      if (value === undefined || value === null) {
        return false;
      }
      if (Array.isArray(value) && value.length === 0) {
        return false;
      }
      return true;
    }),
  );
}
