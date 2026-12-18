import { z } from 'zod';

export const CHANGE_TYPES = [
  'feature',
  'fix',
  'improvement',
  'breaking',
  'deprecation',
  'security',
] as const;

export type ChangeType = (typeof CHANGE_TYPES)[number];

export const CHANGE_TYPE_LABELS: Record<ChangeType, string> = {
  feature: 'Feature',
  fix: 'Bug fix',
  improvement: 'Improvement',
  breaking: 'Breaking',
  deprecation: 'Deprecation',
  security: 'Security',
};

export const AUDIENCES = ['users', 'developers', 'operators'] as const;

export type Audience = (typeof AUDIENCES)[number];

export const AUDIENCE_LABELS: Record<Audience, string> = {
  users: 'End users',
  developers: 'Developers',
  operators: 'Operators',
};

export const STAGES = ['alpha', 'beta', 'ga'] as const;

export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  alpha: 'Alpha',
  beta: 'Beta',
  ga: 'Generally available',
};

const SAFE_URL = /^(https?:\/\/|\.{0,2}\/|[\w-])/i;
const UNSAFE_SCHEME = /^\s*(javascript|vbscript|data|file):/i;

export const assetUrl = z
  .string()
  .trim()
  .min(1)
  .refine((value) => SAFE_URL.test(value) && !UNSAFE_SCHEME.test(value), {
    error: 'must be an http(s) URL or a relative path',
  });

export const isoDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a YYYY-MM-DD date')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'must be a real calendar date');

export const tag = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'tags are lowercase letters, digits and dashes');

export const compareVisualSchema = z.strictObject({
  before: assetUrl,
  after: assetUrl,
  caption: z.string().trim().min(1).optional(),
  alt: z.string().trim().min(1).optional(),
});

export const imageVisualSchema = z.strictObject({
  src: assetUrl,
  caption: z.string().trim().min(1).optional(),
  alt: z.string().trim().min(1).optional(),
});

const diagramSource = z.string().trim().min(1).max(20_000);

export const diagramVisualSchema = z.strictObject({
  diagram: z.union([
    diagramSource,
    z.strictObject({ before: diagramSource, after: diagramSource }),
  ]),
  caption: z.string().trim().min(1).optional(),
  alt: z.string().trim().min(1).optional(),
});

export const visualSchema = z.union([compareVisualSchema, imageVisualSchema, diagramVisualSchema]);

export type CompareVisual = z.infer<typeof compareVisualSchema>;
export type ImageVisual = z.infer<typeof imageVisualSchema>;
export type DiagramVisual = z.infer<typeof diagramVisualSchema>;
export type Visual = z.infer<typeof visualSchema>;

export function isCompare(visual: Visual): visual is CompareVisual {
  return 'before' in visual;
}

export function isDiagram(visual: Visual): visual is DiagramVisual {
  return 'diagram' in visual;
}

export function previewImage(visual: Visual): string | undefined {
  if (isCompare(visual)) {
    return visual.after;
  }
  if (isDiagram(visual)) {
    return undefined;
  }
  return visual.src;
}

export const footprintSchema = z.strictObject({
  area: z.string().trim().min(1),
  files: z.number().int().nonnegative(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
});

export type FootprintArea = z.infer<typeof footprintSchema>;

export const frontmatterSchema = z.strictObject({
  title: z.string().trim().min(1).max(160),
  date: isoDay,
  type: z.enum(CHANGE_TYPES),
  stage: z.enum(STAGES).optional(),
  audience: z.array(z.enum(AUDIENCES)).optional(),
  summary: z.string().trim().min(1).max(400),
  tags: z.array(tag).default([]),
  authors: z.array(z.string().trim().min(1)).default([]),
  pr: z
    .strictObject({
      number: z.number().int().positive(),
      url: z.url({ protocol: /^https?$/ }),
      title: z.string().trim().min(1).max(200).optional(),
    })
    .optional(),
  commit: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/, 'must be a git commit sha')
    .optional(),
  footprint: z.array(footprintSchema).default([]),
  visuals: z.array(visualSchema).default([]),
  draft: z.boolean().default(false),
});

export type FrontmatterInput = z.input<typeof frontmatterSchema>;
export type Frontmatter = z.output<typeof frontmatterSchema>;

export interface Entry {
  readonly slug: string;
  readonly file: string;
  readonly data: Frontmatter;
  readonly body: string;
}

const MERGE_REQUEST_URL = /\/-\/merge_requests\/\d+\/?$/;

export function pullRequestRef(pr: { readonly number: number; readonly url: string }): string {
  return `${MERGE_REQUEST_URL.test(pr.url) ? '!' : '#'}${String(pr.number)}`;
}
