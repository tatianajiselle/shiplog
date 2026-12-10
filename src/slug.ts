const MAX_LENGTH = 60;

export function slugify(text: string): string {
  const base = text
    .normalize('NFKD')
    .replaceAll(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  if (base.length <= MAX_LENGTH) {
    return base || 'change';
  }
  const cut = base.slice(0, MAX_LENGTH);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replaceAll(/-+$/g, '');
}

export function entryFilename(date: string, title: string, prNumber?: number): string {
  const pr = prNumber === undefined ? '' : `pr-${prNumber}-`;
  return `${date}-${pr}${slugify(title)}.md`;
}
