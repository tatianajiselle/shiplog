import { CHANGE_TYPE_LABELS, previewImage } from '../schema.js';
import type { Entry } from '../schema.js';
import { joinUrl, resolveAsset } from './assets.js';
import { entryPath } from './components.js';
import type { RenderContext } from './components.js';
import { isoTimestamp } from './format.js';
import { escapeHtml } from './html.js';
import { renderMarkdown } from './markdown.js';

const FEED_LIMIT = 50;

function absoluteBase(url: string): string {
  return `${url.replace(/\/+$/, '')}/`;
}

function entryUrl(url: string, entry: Entry): string {
  return joinUrl(url, entryPath(entry));
}

function contentHtml(url: string, entry: Entry): string {
  const base = absoluteBase(url);
  const lead = `<p>${escapeHtml(entry.data.summary)}</p>`;
  const visuals = entry.data.visuals
    .map((visual) => {
      const image = previewImage(visual);
      if (image === undefined) {
        return '';
      }
      const alt = escapeHtml(visual.alt ?? visual.caption ?? '');
      return `<p><img src="${escapeHtml(resolveAsset(image, base))}" alt="${alt}"></p>`;
    })
    .join('');
  const body = entry.body ? renderMarkdown(entry.body, base).value : '';
  return `${lead}${visuals}${body}`;
}

function firstImage(url: string, entry: Entry): string | undefined {
  const image = entry.data.visuals.map(previewImage).find((src) => src !== undefined);
  return image === undefined ? undefined : resolveAsset(image, absoluteBase(url));
}

export function atomFeed(ctx: RenderContext, url: string, entries: ReadonlyArray<Entry>): string {
  const items = entries.slice(0, FEED_LIMIT);
  const updated = items[0] ? isoTimestamp(items[0].data.date) : new Date(0).toISOString();
  const x = escapeHtml;
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <title>${x(ctx.config.title)}</title>`,
    ctx.config.description ? `  <subtitle>${x(ctx.config.description)}</subtitle>` : '',
    `  <id>${x(absoluteBase(url))}</id>`,
    `  <link rel="alternate" type="text/html" href="${x(absoluteBase(url))}"/>`,
    `  <link rel="self" type="application/atom+xml" href="${x(joinUrl(url, 'feed.xml'))}"/>`,
    `  <updated>${updated}</updated>`,
    `  <author><name>${x(ctx.config.title)}</name></author>`,
    `  <generator uri="https://github.com/tatianajiselle/shiplog">${x(ctx.generator)}</generator>`,
    ...items.map((entry) => {
      const link = entryUrl(url, entry);
      const stamp = isoTimestamp(entry.data.date);
      return [
        '  <entry>',
        `    <title>${x(entry.data.title)}</title>`,
        `    <link rel="alternate" type="text/html" href="${x(link)}"/>`,
        `    <id>${x(link)}</id>`,
        `    <published>${stamp}</published>`,
        `    <updated>${stamp}</updated>`,
        ...entry.data.authors.map((author) => `    <author><name>${x(author)}</name></author>`),
        `    <category term="${x(entry.data.type)}" label="${x(CHANGE_TYPE_LABELS[entry.data.type])}"/>`,
        ...entry.data.tags.map((tag) => `    <category term="${x(tag)}"/>`),
        `    <summary>${x(entry.data.summary)}</summary>`,
        `    <content type="html">${x(contentHtml(url, entry))}</content>`,
        '  </entry>',
      ].join('\n');
    }),
    '</feed>',
  ];
  return `${lines.filter(Boolean).join('\n')}\n`;
}

export function jsonFeed(ctx: RenderContext, url: string, entries: ReadonlyArray<Entry>): string {
  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: ctx.config.title,
    home_page_url: absoluteBase(url),
    feed_url: joinUrl(url, 'feed.json'),
    ...(ctx.config.description ? { description: ctx.config.description } : {}),
    language: 'en',
    items: entries.slice(0, FEED_LIMIT).map((entry) => {
      const image = firstImage(url, entry);
      return {
        id: entryUrl(url, entry),
        url: entryUrl(url, entry),
        title: entry.data.title,
        summary: entry.data.summary,
        content_html: contentHtml(url, entry),
        date_published: isoTimestamp(entry.data.date),
        tags: [entry.data.type, ...entry.data.tags],
        ...(image ? { image } : {}),
        ...(entry.data.authors.length > 0
          ? { authors: entry.data.authors.map((name) => ({ name })) }
          : {}),
        ...(entry.data.pr ? { external_url: entry.data.pr.url } : {}),
      };
    }),
  };
  return `${JSON.stringify(feed, null, 2)}\n`;
}

export function sitemap(
  url: string,
  entries: ReadonlyArray<Entry>,
  pages: ReadonlyArray<string> = [],
): string {
  const urls = [
    { loc: absoluteBase(url), lastmod: entries[0]?.data.date },
    ...pages.map((page) => ({ loc: joinUrl(url, page), lastmod: undefined })),
    ...entries.map((entry) => ({ loc: entryUrl(url, entry), lastmod: entry.data.date })),
  ];
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      ({ loc, lastmod }) =>
        `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');
}
