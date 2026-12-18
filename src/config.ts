import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { describeIssues, ShiplogError } from './errors.js';
import { AUDIENCES, CHANGE_TYPES } from './schema.js';

export const CONFIG_FILE = 'shiplog.config.json';

export const DEFAULT_DIAGRAM_SCRIPT =
  'https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs';

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb color');

const areaSchema = z.strictObject({
  name: z.string().trim().min(1).max(40),
  match: z.array(z.string().min(1)).min(1),
  color: hexColor.optional(),
  audience: z.array(z.enum(AUDIENCES)).default([]),
});

export type AreaConfig = z.infer<typeof areaSchema>;

const DEFAULT_LABEL_TYPES: Record<string, (typeof CHANGE_TYPES)[number]> = {
  feature: 'feature',
  enhancement: 'improvement',
  improvement: 'improvement',
  bug: 'fix',
  fix: 'fix',
  security: 'security',
  breaking: 'breaking',
  'breaking change': 'breaking',
  deprecation: 'deprecation',
};

const DEFAULT_LABEL_TAGS: Record<string, string> = {
  performance: 'performance',
  internal: 'internal',
  chore: 'internal',
  dependencies: 'internal',
  documentation: 'internal',
};

const ingestSchema = z.strictObject({
  labels: z.record(z.string(), z.enum(CHANGE_TYPES)).default(DEFAULT_LABEL_TYPES),
  labelTags: z
    .record(
      z.string(),
      z
        .string()
        .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'tags are lowercase letters, digits and dashes'),
    )
    .default(DEFAULT_LABEL_TAGS),
  skipLabels: z.array(z.string()).default(['skip-changelog', 'no-changelog']),
  skipBots: z.boolean().default(true),
  defaultType: z.enum(CHANGE_TYPES).default('improvement'),
});

export const configSchema = z.strictObject({
  $schema: z.string().optional(),
  title: z.string().trim().min(1).default('Shiplog'),
  description: z.string().trim().default('What behaves differently, and since when.'),
  url: z.url({ protocol: /^https?$/ }).optional(),
  basePath: z.string().default('/'),
  repo: z
    .string()
    .regex(/^[\w.-]+(?:\/[\w.-]+)+$/, 'must look like owner/name or group/subgroup/name')
    .optional(),
  entries: z.string().min(1).default('changelog'),
  accent: hexColor.default('#7553ff'),
  pageSize: z.number().int().min(5).max(200).default(25),
  areas: z.array(areaSchema).default([]),
  ingest: ingestSchema.default(ingestSchema.parse({})),
  diagrams: z
    .strictObject({
      script: z
        .string()
        .trim()
        .min(1)
        .refine(
          (value) =>
            /^https:\/\/[^/]/i.test(value) ||
            (!/^[a-z][a-z0-9+.-]*:/i.test(value) && !value.startsWith('//')),
          { error: 'must be an https URL or a relative path' },
        )
        .default(DEFAULT_DIAGRAM_SCRIPT),
    })
    .default({ script: DEFAULT_DIAGRAM_SCRIPT }),
});

export type ConfigInput = z.input<typeof configSchema>;
export type Config = z.output<typeof configSchema>;

export interface LoadedConfig {
  readonly config: Config;
  readonly root: string;
  readonly file: string | undefined;
}

export function parseConfig(input: unknown, source = CONFIG_FILE): Config {
  const result = configSchema.safeParse(input);
  if (!result.success) {
    throw new ShiplogError(`${source}: invalid configuration`, describeIssues(result.error));
  }
  const names = new Set<string>();
  for (const area of result.data.areas) {
    const key = area.name.toLowerCase();
    if (names.has(key)) {
      throw new ShiplogError(`${source}: invalid configuration`, [
        `areas: duplicate area name "${area.name}"`,
      ]);
    }
    names.add(key);
  }
  return result.data;
}

export async function loadConfig(root: string): Promise<LoadedConfig> {
  const file = path.join(root, CONFIG_FILE);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (isNotFound(error)) {
      return { config: parseConfig({}), root, file: undefined };
    }
    throw error;
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ShiplogError(`${file}: invalid JSON`, [reason]);
  }
  return { config: parseConfig(json, file), root, file };
}

export function isNotFound(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
