import { findImages, removeImages, toPlainText } from './markdown-parts.js';
import type { FoundImage } from './markdown-parts.js';
import type { Visual } from './schema.js';

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const LABEL = /^(before|after)\s*:?$/i;
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})\s*([\w-]*)/;

const SIDES = ['before', 'after'] as const;

type Side = (typeof SIDES)[number];
type Item = { kind: 'image'; image: FoundImage } | { kind: 'diagram'; source: string };

function readFence(
  lines: Array<string>,
  start: number,
): { source: string; end: number; lang: string } {
  const open = FENCE_OPEN.exec(lines[start] ?? '');
  const marker = open?.[1] ?? '```';
  const body: Array<string> = [];
  let i = start + 1;
  for (; i < lines.length; i++) {
    const close = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(lines[i] ?? '');
    if (close?.[1]?.startsWith(marker.charAt(0)) && close[1].length >= marker.length) {
      break;
    }
    body.push(lines[i] ?? '');
  }
  return { source: body.join('\n').trim(), end: i, lang: (open?.[2] ?? '').toLowerCase() };
}

export function parseVisuals(section: string): Array<Visual> {
  const visuals: Array<Visual> = [];
  const lines = section.split(/\r?\n/);
  let pendingLabel: Side | undefined;
  let pendingBefore: Item | undefined;

  const flushBefore = () => {
    if (pendingBefore) {
      visuals.push(single(pendingBefore));
    }
    pendingBefore = undefined;
  };

  const place = (item: Item) => {
    if (pendingLabel === 'before') {
      flushBefore();
      pendingBefore = item;
    } else if (pendingLabel === 'after' && pendingBefore?.kind === item.kind) {
      visuals.push(pair(pendingBefore, item));
      pendingBefore = undefined;
    } else {
      flushBefore();
      visuals.push(single(item));
    }
    pendingLabel = undefined;
  };

  for (let i = 0; i < lines.length; i++) {
    if (FENCE_OPEN.test(lines[i] ?? '')) {
      const fence = readFence(lines, i);
      i = fence.end;
      if (fence.lang === 'mermaid' && fence.source) {
        place({ kind: 'diagram', source: fence.source });
      }
      continue;
    }

    if (TABLE_ROW.test(lines[i] ?? '')) {
      const table: Array<string> = [];
      while (i < lines.length && TABLE_ROW.test(lines[i] ?? '')) {
        table.push(lines[i++] ?? '');
      }
      i--;
      flushBefore();
      pendingLabel = undefined;
      visuals.push(...parseTable(table));
      continue;
    }

    const line = lines[i] ?? '';
    const match = LABEL.exec(toPlainText(removeImages(line)))?.[1]?.toLowerCase();
    const label = SIDES.find((side) => side === match);
    if (label) {
      pendingLabel = label;
    }
    for (const image of findImages(line)) {
      place({ kind: 'image', image });
    }
  }
  flushBefore();
  return dedupe(visuals);
}

function parseTable(rows: Array<string>): Array<Visual> {
  const [header = '', ...rest] = rows;
  const headerCells = cells(header).map((cell) => toPlainText(cell).toLowerCase());
  const hasDivider = rest[0] !== undefined && TABLE_DIVIDER.test(rest[0]);
  const body = hasDivider ? rest.slice(1) : rows;
  const beforeAt = headerCells.findIndex((cell) => cell.includes('before'));
  const afterAt = headerCells.findIndex((cell) => cell.includes('after'));
  const paired = hasDivider && beforeAt >= 0 && afterAt >= 0;
  const visuals: Array<Visual> = [];

  for (const row of body) {
    const rowCells = cells(row);
    const caption = rowCells
      .filter((cell) => findImages(cell).length === 0)
      .map(toPlainText)
      .filter(Boolean)
      .join(' · ');

    if (paired) {
      const before = findImages(rowCells[beforeAt] ?? '')[0];
      const after = findImages(rowCells[afterAt] ?? '')[0];
      if (before && after) {
        visuals.push(compare(before, after, caption));
        continue;
      }
    }
    for (const cell of rowCells) {
      for (const image of findImages(cell)) {
        visuals.push(single({ kind: 'image', image }, caption));
      }
    }
  }
  return visuals;
}

function cells(row: string): Array<string> {
  return row
    .trim()
    .replaceAll(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

function single(item: Item, caption?: string): Visual {
  if (item.kind === 'diagram') {
    return { diagram: item.source };
  }
  return {
    src: item.image.src,
    ...(item.image.alt ? { alt: item.image.alt } : {}),
    ...(caption ? { caption } : {}),
  };
}

function pair(before: Item, after: Item): Visual {
  if (before.kind === 'diagram' && after.kind === 'diagram') {
    return { diagram: { before: before.source, after: after.source } };
  }
  if (before.kind === 'image' && after.kind === 'image') {
    return compare(before.image, after.image);
  }
  return single(after);
}

function compare(before: FoundImage, after: FoundImage, caption?: string): Visual {
  const alt = after.alt || before.alt;
  return {
    before: before.src,
    after: after.src,
    ...(alt ? { alt } : {}),
    ...(caption ? { caption } : {}),
  };
}

function dedupe(visuals: Array<Visual>): Array<Visual> {
  const seen = new Set<string>();
  return visuals.filter((visual) => {
    const key =
      'src' in visual
        ? visual.src
        : 'diagram' in visual
          ? JSON.stringify(visual.diagram)
          : `${visual.before}|${visual.after}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
