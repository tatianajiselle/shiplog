export interface FoundImage {
  readonly src: string;
  readonly alt: string;
  readonly index: number;
  readonly length: number;
}

const MD_IMAGE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
const HTML_IMAGE = /<img\b[^>]*>/gi;
const HTML_ATTR = /\b(src|alt)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const UNSAFE_SCHEME = /^\s*(javascript|vbscript|data|file):/i;

function isSafeUrl(url: string): boolean {
  return url.length > 0 && !UNSAFE_SCHEME.test(url);
}

export function findImages(text: string): Array<FoundImage> {
  const found: Array<FoundImage> = [];
  for (const match of text.matchAll(MD_IMAGE)) {
    const [whole, alt = '', src = ''] = match;
    if (isSafeUrl(src)) {
      found.push({ src, alt: alt.trim(), index: match.index, length: whole.length });
    }
  }
  for (const match of text.matchAll(HTML_IMAGE)) {
    const attrs: Record<string, string> = {};
    for (const attr of match[0].matchAll(HTML_ATTR)) {
      const [, name = '', dq, sq, bare] = attr;
      attrs[name.toLowerCase()] = decodeEntities(dq ?? sq ?? bare ?? '');
    }
    const src = attrs.src ?? '';
    if (isSafeUrl(src)) {
      found.push({
        src,
        alt: (attrs.alt ?? '').trim(),
        index: match.index,
        length: match[0].length,
      });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

export function removeImages(text: string): string {
  return text.replaceAll(MD_IMAGE, '').replaceAll(HTML_IMAGE, '');
}

export function toPlainText(markdown: string): string {
  return removeImages(markdown)
    .replaceAll(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replaceAll(/<[^>]+>/g, '')
    .replaceAll(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replaceAll(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, '$1$2')
    .replaceAll(/`([^`]+)`/g, '$1')
    .replaceAll(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, '')
    .replaceAll(/^\s*>\s?/gm, '')
    .replaceAll(/^\s*#{1,6}\s+/gm, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) {
    return text;
  }
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+/;

function firstListItem(block: string): string {
  const [head = '', ...rest] = block.split(/\r?\n/);
  const next = rest.findIndex((line) => LIST_ITEM.test(line));
  return [head, ...(next === -1 ? rest : rest.slice(0, next))].join('\n');
}

export function firstParagraph(markdown: string): string {
  for (const block of markdown.split(/\r?\n\s*\r?\n/)) {
    const content = block.replaceAll(/^\s{0,3}#{1,6}\s.*$/gm, '').trim();
    const text = toPlainText(LIST_ITEM.test(content) ? firstListItem(content) : content);
    if (text) {
      return text;
    }
  }
  return '';
}

function normalizeHeading(heading: string): string {
  return heading
    .toLowerCase()
    .replaceAll(/[^a-z0-9 ]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function takeSection(
  markdown: string,
  keys: ReadonlyArray<string>,
): { content: string; rest: string } {
  const lines = markdown.split(/\r?\n/);
  let fence: string | undefined;
  let start = -1;
  let level = 0;
  let end = lines.length;
  for (const [index, line] of lines.entries()) {
    const fenceMatch = FENCE.exec(line);
    if (fenceMatch?.[1]) {
      const marker = fenceMatch[1];
      if (fence === undefined) {
        fence = marker;
      } else if (fence.startsWith(marker.charAt(0)) && marker.length >= fence.length) {
        fence = undefined;
      }
      continue;
    }
    const heading = fence === undefined ? /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line) : null;
    if (!heading?.[1] || !heading[2]) {
      continue;
    }
    if (start === -1 && keys.includes(normalizeHeading(heading[2]))) {
      start = index;
      level = heading[1].length;
    } else if (start !== -1 && heading[1].length <= level) {
      end = index;
      break;
    }
  }
  if (start === -1) {
    return { content: '', rest: markdown.trim() };
  }
  return {
    content: lines
      .slice(start + 1, end)
      .join('\n')
      .trim(),
    rest: [...lines.slice(0, start), ...lines.slice(end)]
      .join('\n')
      .replaceAll(/\n{3,}/g, '\n\n')
      .trim(),
  };
}

function decodeEntities(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}
