import type { Config } from './config.js';
import { AUDIENCES } from './schema.js';
import type { Audience, Entry } from './schema.js';

export function audiencesEnabled(config: Config, entries: ReadonlyArray<Entry>): boolean {
  return (
    config.areas.some((area) => area.audience.length > 0) ||
    entries.some((entry) => entry.data.audience !== undefined)
  );
}

export function entryAudiences(entry: Entry, config: Config): Array<Audience> {
  const found = new Set<Audience>(entry.data.audience ?? []);
  if (entry.data.audience === undefined) {
    const byArea = new Map(config.areas.map((area) => [area.name, area.audience]));
    for (const area of entry.data.footprint) {
      for (const audience of byArea.get(area.area) ?? []) {
        found.add(audience);
      }
    }
  }
  return AUDIENCES.filter((audience) => found.has(audience));
}
