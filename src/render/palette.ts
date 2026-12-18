import type { Config } from '../config.js';
import type { Entry } from '../schema.js';

export const AREA_PALETTE = [
  '#5470e0',
  '#2f9e6b',
  '#e0890f',
  '#d6409f',
  '#0ea5b7',
  '#8b5cf6',
  '#e5484d',
  '#a0785a',
  '#6f9e14',
  '#3d8bd4',
] as const;

export const OTHER_AREA_COLOR = 'var(--area-other)';

export function isOtherArea(name: string): boolean {
  return name.trim().toLowerCase() === 'other';
}

export function buildAreaColors(
  entries: ReadonlyArray<Entry>,
  config: Config,
): Map<string, string> {
  const colors = new Map<string, string>();
  let next = 0;
  const take = (): string => AREA_PALETTE[next++ % AREA_PALETTE.length] ?? AREA_PALETTE[0];

  for (const area of config.areas) {
    if (isOtherArea(area.name)) {
      continue;
    }
    colors.set(area.name, area.color ?? take());
  }

  const churn = new Map<string, number>();
  for (const entry of entries) {
    for (const area of entry.data.footprint) {
      if (colors.has(area.area) || isOtherArea(area.area)) {
        continue;
      }
      churn.set(area.area, (churn.get(area.area) ?? 0) + area.additions + area.deletions);
    }
  }
  const discovered = [...churn.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [name] of discovered) {
    colors.set(name, take());
  }

  return colors;
}

export function areaColor(colors: ReadonlyMap<string, string>, name: string): string {
  if (isOtherArea(name)) {
    return OTHER_AREA_COLOR;
  }
  return colors.get(name) ?? OTHER_AREA_COLOR;
}
