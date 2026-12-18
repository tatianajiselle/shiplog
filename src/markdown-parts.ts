const MD_IMAGE = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
const HTML_IMAGE = /<img\b[^>]*>/gi;

export function toPlainText(markdown: string): string {
  return markdown
    .replaceAll(MD_IMAGE, '')
    .replaceAll(HTML_IMAGE, '')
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
