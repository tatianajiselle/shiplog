import { z } from 'zod';
import { AUDIENCES, CHANGE_TYPES, STAGES } from './schema.js';

export const API_VERSION = 1;

const text = z.string().min(1);
const optionalText = text.optional();

const visual = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('image'), src: text, caption: optionalText, alt: optionalText }),
  z.strictObject({
    kind: z.literal('compare'),
    before: text,
    after: text,
    caption: optionalText,
    alt: optionalText,
  }),
  z.strictObject({
    kind: z.literal('diagram'),
    language: z.literal('mermaid'),
    source: text,
    caption: optionalText,
    alt: optionalText,
  }),
  z.strictObject({
    kind: z.literal('diagram-compare'),
    language: z.literal('mermaid'),
    before: text,
    after: text,
    caption: optionalText,
    alt: optionalText,
  }),
]);

const entry = z.strictObject({
  id: text.describe('Stable slug, unique within this changelog'),
  url: text.describe('Human-readable page'),
  markdownUrl: text.describe('The same change as Markdown'),
  title: text,
  date: z.iso.date(),
  type: z.enum(CHANGE_TYPES),
  typeLabel: text,
  stage: z.enum(STAGES).optional(),
  summary: text.describe('Why the change matters, in one or two sentences'),
  body: z.string().describe('Full write-up as Markdown, links made absolute'),
  tags: z.array(text),
  audiences: z.array(z.enum(AUDIENCES)).describe('Who notices; empty means internal only'),
  areas: z.array(text).describe('Subsystems touched, largest first'),
  footprint: z.array(
    z.strictObject({
      area: text,
      files: z.int().nonnegative(),
      additions: z.int().nonnegative(),
      deletions: z.int().nonnegative(),
    }),
  ),
  authors: z.array(text),
  pr: z.strictObject({ number: z.int().positive(), url: text }).optional(),
  commit: optionalText,
  visuals: z.array(visual),
});

const facet = z.strictObject({
  id: text,
  label: text,
  count: z.int().nonnegative(),
  url: optionalText,
});

export const changelogApiSchema = z
  .strictObject({
    $schema: text,
    version: z.literal(API_VERSION),
    title: text,
    description: optionalText,
    home: text,
    generator: text,
    updated: z.iso.date().optional(),
    count: z.int().nonnegative(),
    types: z.array(facet),
    audiences: z.array(facet),
    areas: z.array(facet.extend({ audiences: z.array(z.enum(AUDIENCES)) })),
    entries: z.array(entry).describe('Newest first'),
  })
  .meta({
    title: 'shiplog changelog',
    description: 'Every change in a shiplog site, newest first.',
  });

export type ChangelogApi = z.infer<typeof changelogApiSchema>;
export type ApiEntry = ChangelogApi['entries'][number];
export type ApiVisual = ApiEntry['visuals'][number];

export function changelogJsonSchema(id: string): Record<string, unknown> {
  return {
    ...z.toJSONSchema(changelogApiSchema, { target: 'draft-2020-12' }),
    $id: id,
  };
}
