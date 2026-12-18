import { entryAudiences } from '../audience.js';
import type { Config } from '../config.js';
import { AUDIENCE_LABELS, AUDIENCES } from '../schema.js';
import type { Entry } from '../schema.js';
import { slugify } from '../slug.js';
import { isOtherArea } from './palette.js';

export type GroupKind = 'area' | 'audience';

export const UNDER_THE_HOOD = 'none';

export interface Group {
  readonly kind: GroupKind;
  readonly key: string;
  readonly slug: string;
  readonly label: string;
  readonly entries: ReadonlyArray<Entry>;
}

export const GROUP_ROOTS: Record<GroupKind, string> = {
  area: 'areas/',
  audience: 'audiences/',
};

export function groupPath(group: Pick<Group, 'kind' | 'slug'>): string {
  return `${GROUP_ROOTS[group.kind]}${group.slug}/`;
}

export function areaSlugs(names: Iterable<string>): Map<string, string> {
  const slugs = new Map<string, string>();
  const taken = new Set<string>();
  for (const name of names) {
    if (slugs.has(name)) {
      continue;
    }
    const base = slugify(name) === 'change' ? 'area' : slugify(name);
    let slug = base;
    for (let n = 2; taken.has(slug); n++) {
      slug = `${base}-${String(n)}`;
    }
    taken.add(slug);
    slugs.set(name, slug);
  }
  return slugs;
}

export function areaGroups(
  entries: ReadonlyArray<Entry>,
  slugs: ReadonlyMap<string, string>,
  order: ReadonlyArray<string> = [],
): Array<Group> {
  const rank = (name: string): number => {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  };
  const byArea = new Map<string, Array<Entry>>();
  for (const entry of entries) {
    for (const area of entry.data.footprint) {
      byArea.set(area.area, [...(byArea.get(area.area) ?? []), entry]);
    }
  }
  return [...byArea.entries()]
    .sort(
      ([a, left], [b, right]) =>
        Number(isOtherArea(a)) - Number(isOtherArea(b)) ||
        rank(a) - rank(b) ||
        right.length - left.length ||
        a.localeCompare(b),
    )
    .map(([name, grouped]) => ({
      kind: 'area',
      key: name,
      slug: slugs.get(name) ?? slugify(name),
      label: name,
      entries: grouped,
    }));
}

export function audienceGroups(entries: ReadonlyArray<Entry>, config: Config): Array<Group> {
  const buckets = new Map<string, Array<Entry>>();
  for (const entry of entries) {
    const audiences = entryAudiences(entry, config);
    for (const key of audiences.length > 0 ? audiences : [UNDER_THE_HOOD]) {
      buckets.set(key, [...(buckets.get(key) ?? []), entry]);
    }
  }
  const groups: Array<Group> = AUDIENCES.filter((audience) => buckets.has(audience)).map(
    (audience) => ({
      kind: 'audience',
      key: audience,
      slug: audience,
      label: AUDIENCE_LABELS[audience],
      entries: buckets.get(audience) ?? [],
    }),
  );
  const rest = buckets.get(UNDER_THE_HOOD);
  if (rest) {
    groups.push({
      kind: 'audience',
      key: UNDER_THE_HOOD,
      slug: 'under-the-hood',
      label: 'Under the hood',
      entries: rest,
    });
  }
  return groups;
}
