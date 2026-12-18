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
const HEADING = /^\s{0,3}#{1,3}\s+(.+?)\s*#*\s*$/;
const UNSAFE_SCHEME = /^\s*(javascript|vbscript|data|file):/i;

export function isSafeUrl(url: string): boolean {
  return url.length > 0 && !UNSAFE_SCHEME.test(url);
}

export function stripComments(markdown: string): string {
  return markdown.replaceAll(/<!--[\s\S]*?(?:-->|$)/g, '');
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

export function htmlImagesToMarkdown(text: string): string {
  return text.replaceAll(HTML_IMAGE, (tag) => {
    const [image] = findImages(tag);
    return image ? `![${image.alt.replaceAll(/[[\]]/g, '')}](${image.src})` : '';
  });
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

export function splitFirstParagraph(markdown: string): { first: string; rest: string } {
  const blocks = markdown.split(/\r?\n\s*\r?\n/);
  const index = blocks.findIndex((block) => firstParagraph(block));
  if (index === -1) {
    return { first: '', rest: '' };
  }
  return {
    first: firstParagraph(blocks[index] ?? ''),
    rest: blocks
      .slice(index + 1)
      .join('\n\n')
      .trim(),
  };
}

export function normalizeHeading(heading: string): string {
  return heading
    .toLowerCase()
    .replaceAll(/[^a-z0-9 ]+/g, ' ')
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export interface Section {
  readonly heading: string;
  readonly key: string;
  readonly content: string;
}

export function splitSections(markdown: string): { preamble: string; sections: Array<Section> } {
  const lines = markdown.split(/\r?\n/);
  const sections: Array<{ heading: string; key: string; lines: Array<string> }> = [];
  const preamble: Array<string> = [];
  let fence: string | undefined;

  for (const line of lines) {
    const fenceMatch = FENCE.exec(line);
    if (fenceMatch?.[1]) {
      const marker = fenceMatch[1];
      if (fence === undefined) {
        fence = marker;
      } else if (fence.startsWith(marker.charAt(0)) && marker.length >= fence.length) {
        fence = undefined;
      }
    }
    const heading = fence === undefined && !fenceMatch ? HEADING.exec(line) : null;
    if (heading?.[1]) {
      sections.push({ heading: heading[1].trim(), key: normalizeHeading(heading[1]), lines: [] });
      continue;
    }
    (sections.at(-1)?.lines ?? preamble).push(line);
  }

  return {
    preamble: preamble.join('\n').trim(),
    sections: sections.map(({ heading, key, lines: body }) => ({
      heading,
      key,
      content: body.join('\n').trim(),
    })),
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
