import { groupByDay } from '../entries.js';
import { firstParagraph } from '../markdown-parts.js';
import { entryAudiences } from '../audience.js';
import { AUDIENCE_LABELS, AUDIENCES, CHANGE_TYPE_LABELS, CHANGE_TYPES } from '../schema.js';
import type { ChangeType, Entry } from '../schema.js';
import { API_PATH, apiEntry, entryMarkdownPath, LLMS_PATH, publicUrl } from './agents.js';
import { activityChart, weeklyActivity } from './activity.js';
import { joinUrl, resolveAsset } from './assets.js';
import {
  badges,
  entryCard,
  entryPath,
  factList,
  footprintDetail,
  footprintTotals,
  href,
  tagList,
  visualBlock,
} from './components.js';
import type { RenderContext } from './components.js';
import { formatDay, formatNumber, formatWeekday, plural } from './format.js';
import { GROUP_ROOTS, groupPath } from './groups.js';
import type { Group, GroupKind } from './groups.js';
import { html, raw } from './html.js';
import type { SafeHtml } from './html.js';
import { renderMarkdown } from './markdown.js';
import { areaColor, isOtherArea } from './palette.js';

const PROJECT_URL = 'https://github.com/tatianajiselle/shiplog';

const THEME_SCRIPT = `(function(){var d=document.documentElement;d.classList.add('js');try{var t=localStorage.getItem('shiplog-theme');if(t==='light'||t==='dark')d.setAttribute('data-theme',t)}catch(e){}})();`;

const ICON_SUN = raw(
  '<svg class="icon icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
);
const ICON_MOON = raw(
  '<svg class="icon icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>',
);
const ICON_FEED = raw(
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14"/><circle cx="6" cy="18" r="1.5"/></svg>',
);
const ICON_SEARCH = raw(
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>',
);
const ICON_REPO = raw(
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11a1 1 0 0 1 1 1v14H7.5A1.5 1.5 0 0 0 6 19.5v0A1.5 1.5 0 0 0 7.5 21H18M6 19.5V4a1 1 0 0 1 1-1"/></svg>',
);
const ICON_ARROW_LEFT = raw(
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
);
const ICON_ARROW_RIGHT = raw(
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
);
const BRAND_MARK = raw(
  '<svg class="brand-mark" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="6"/><path d="M7 8.5h10M7 12h7M7 15.5h4"/></svg>',
);

interface LayoutOptions {
  readonly title: string;
  readonly description: string;
  readonly path: string;
  readonly body: SafeHtml;
  readonly pageClass: string;
  readonly noindex?: boolean;
  readonly markdown?: string;
  readonly structured?: Record<string, unknown>;
  readonly view?: View;
}

const JSON_LD_ESCAPES = /[<>&\u2028\u2029]/g;

function jsonLd(value: Record<string, unknown>): SafeHtml {
  const json = JSON.stringify({ '@context': 'https://schema.org', ...value }).replaceAll(
    JSON_LD_ESCAPES,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  return raw(`<script type="application/ld+json">${json}</script>`);
}

function layout(ctx: RenderContext, options: LayoutOptions): string {
  const { config } = ctx;
  const canonical = ctx.url ? joinUrl(ctx.url, options.path) : undefined;
  const pageTitle =
    options.title === config.title ? config.title : `${options.title} · ${config.title}`;
  const doc = html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${pageTitle}</title>
        <meta name="description" content="${options.description}" />
        <meta name="generator" content="${ctx.generator}" />
        <meta name="shiplog-diagrams" content="${resolveAsset(config.diagrams.script, ctx.base)}" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#f2f1ef" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#1a1030" media="(prefers-color-scheme: dark)" />
        ${options.noindex ? html`<meta name="robots" content="noindex" />` : ''}
        ${canonical ? html`<link rel="canonical" href="${canonical}" />` : ''}
        <meta property="og:type" content="website" />
        <meta property="og:title" content="${pageTitle}" />
        <meta property="og:description" content="${options.description}" />
        ${canonical ? html`<meta property="og:url" content="${canonical}" />` : ''}
        ${
          ctx.feeds
            ? html`<link
                  rel="alternate"
                  type="application/atom+xml"
                  title="${config.title}"
                  href="${href(ctx, 'feed.xml')}"
                />
                <link
                  rel="alternate"
                  type="application/feed+json"
                  title="${config.title}"
                  href="${href(ctx, 'feed.json')}"
                />`
            : ''
        }
        <link
          rel="alternate"
          type="application/json"
          title="${config.title} (JSON)"
          href="${href(ctx, API_PATH)}"
        />
        <link rel="alternate" type="text/plain" title="llms.txt" href="${href(ctx, LLMS_PATH)}" />
        ${
          options.markdown
            ? html`<link
                rel="alternate"
                type="text/markdown"
                href="${href(ctx, options.markdown)}"
              />`
            : ''
        }
        ${options.structured ? jsonLd(options.structured) : ''}
        <link rel="icon" href="${href(ctx, 'assets/favicon.svg')}" type="image/svg+xml" />
        <link
          rel="preload"
          href="${href(ctx, 'assets/fonts/display.woff2')}"
          as="font"
          type="font/woff2"
          crossorigin
        />
        <link rel="stylesheet" href="${href(ctx, `assets/style.css?v=${ctx.version}`)}" />
        <style>
          :root {
            --accent: ${config.accent};
          }
        </style>
        <script>
          ${raw(THEME_SCRIPT)};
        </script>
        <script type="module" defer src="${href(ctx, `assets/app.js?v=${ctx.version}`)}"></script>
      </head>
      <body class="${options.pageClass}">
        <a class="skip-link" href="#main">Skip to content</a>
        ${siteHeader(ctx, options.view)} ${options.body} ${siteFooter(ctx)}
      </body>
    </html>`;
  return `${doc.value.trim()}\n`;
}

function siteHeader(ctx: RenderContext, view?: View): SafeHtml {
  const { config } = ctx;
  const views = availableViews(ctx);
  return html`<header class="site-header">
    <div class="wrap site-header-inner">
      <a class="brand" href="${href(ctx)}">${BRAND_MARK}<span>${config.title}</span></a>
      ${
        views.length > 1
          ? html`<nav class="site-nav" aria-label="Views">
              ${views.map(
                (item) =>
                  html`<a
                    href="${href(ctx, item === 'timeline' ? '' : GROUP_ROOTS[item])}"
                    ${item === view ? html`aria-current="page"` : ''}
                    >${VIEW_LABELS[item]}</a
                  >`,
              )}
            </nav>`
          : ''
      }
      <div class="header-actions">
        ${
          config.repo
            ? html`<a class="icon-button" href="https://github.com/${config.repo}"
                >${ICON_REPO}<span class="icon-label">Repository</span></a
              >`
            : ''
        }
        <button class="icon-button theme-toggle" type="button" aria-label="Toggle color theme">
          ${ICON_SUN}${ICON_MOON}
        </button>
        ${
          ctx.feeds
            ? html`<a class="sticker-button" href="${href(ctx, 'feed.xml')}"
                >${ICON_FEED}<span>Subscribe</span></a
              >`
            : ''
        }
      </div>
    </div>
  </header>`;
}

function siteFooter(ctx: RenderContext): SafeHtml {
  return html`<footer class="site-footer">
    <p class="footer-mark wrap" aria-hidden="true">${ctx.config.title}</p>
    <div class="wrap site-footer-inner">
      <p>${ctx.config.title}</p>
      <p>
        <span class="footer-label">For agents</span>
        <a href="${href(ctx, LLMS_PATH)}">llms.txt</a> ·
        <a href="${href(ctx, API_PATH)}">changelog.json</a>
        ${
          ctx.feeds
            ? html` · <a href="${href(ctx, 'feed.xml')}">Atom</a> ·
                <a href="${href(ctx, 'feed.json')}">JSON Feed</a>`
            : ''
        }
      </p>
      <p>Built with <a href="${PROJECT_URL}">shiplog</a></p>
    </div>
  </footer>`;
}

interface Facet {
  readonly value: string;
  readonly label: string;
  readonly count: number;
  readonly color?: string;
}

function typeFacets(entries: ReadonlyArray<Entry>): Array<Facet> {
  const counts = new Map<ChangeType, number>();
  for (const entry of entries) {
    counts.set(entry.data.type, (counts.get(entry.data.type) ?? 0) + 1);
  }
  return CHANGE_TYPES.map((type) => ({
    value: type,
    label: CHANGE_TYPE_LABELS[type],
    count: counts.get(type) ?? 0,
  }));
}

function areaFacets(ctx: RenderContext, entries: ReadonlyArray<Entry>): Array<Facet> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const area of entry.data.footprint) {
      counts.set(area.area, (counts.get(area.area) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort(
      (a, b) =>
        Number(isOtherArea(a[0])) - Number(isOtherArea(b[0])) ||
        b[1] - a[1] ||
        a[0].localeCompare(b[0]),
    )
    .map(([value, count]) => ({
      value,
      label: value,
      count,
      color: areaColor(ctx.areaColors, value),
    }));
}

function audienceFacets(ctx: RenderContext, entries: ReadonlyArray<Entry>): Array<Facet> {
  if (!ctx.views.audiences) {
    return [];
  }
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const audience of entryAudiences(entry, ctx.config)) {
      counts.set(audience, (counts.get(audience) ?? 0) + 1);
    }
  }
  return AUDIENCES.filter((audience) => counts.has(audience)).map((audience) => ({
    value: audience,
    label: AUDIENCE_LABELS[audience],
    count: counts.get(audience) ?? 0,
  }));
}

const FACET_VISIBLE = 8;

const DATE_PRESETS = [7, 30, 90] as const;

function dateGroup(entries: ReadonlyArray<Entry>): SafeHtml {
  const newest = entries[0]?.data.date;
  const oldest = entries.at(-1)?.data.date;
  if (!newest || !oldest || newest === oldest) {
    return raw('');
  }
  return html`<div
    class="facet date-range"
    role="group"
    aria-labelledby="facet-date"
    data-date-range
  >
    <p class="facet-label" id="facet-date">Date</p>
    <div class="date-presets">
      ${DATE_PRESETS.map(
        (days) =>
          html`<button
            class="date-preset"
            type="button"
            data-date-preset="${String(days)}"
            aria-pressed="false"
          >
            ${String(days)} days
          </button>`,
      )}
    </div>
    <div class="date-fields">
      <label class="date-field">
        <span>From</span>
        <input type="date" name="from" min="${oldest}" max="${newest}" data-date-from />
      </label>
      <label class="date-field">
        <span>To</span>
        <input type="date" name="to" min="${oldest}" max="${newest}" data-date-to />
      </label>
    </div>
  </div>`;
}

function facetGroup(
  name: 'type' | 'area' | 'audience',
  label: string,
  facets: ReadonlyArray<Facet>,
  total: number,
): SafeHtml {
  if (facets.length === 0 || facets.every((facet) => facet.count >= total)) {
    return raw('');
  }
  const id = `facet-${name}`;
  const hidden = facets.length - FACET_VISIBLE;
  return html`<div class="facet" role="group" aria-labelledby="${id}" data-facet>
    <p class="facet-label" id="${id}">${label}</p>
    <ul class="facet-list" role="list">
      ${facets.map(
        (facet, index) =>
          html`<li ${index >= FACET_VISIBLE && hidden > 1 ? html`class="facet-extra"` : ''}>
            <button
              class="facet-option"
              type="button"
              data-filter="${name}"
              data-value="${facet.value}"
              ${name === 'type' ? html`data-type="${facet.value}"` : ''}
              ${name === 'audience' ? html`data-audience="${facet.value}"` : ''}
              aria-pressed="false"
              ${facet.count === 0 ? html`disabled` : ''}
            >
              <span class="facet-check" aria-hidden="true"></span>
              <span
                class="dot"
                aria-hidden="true"
                ${facet.color ? html`style="--c:${facet.color}"` : ''}
              ></span>
              <span class="facet-name">${facet.label}</span>
              <span class="facet-count">${formatNumber(facet.count)}</span>
            </button>
          </li>`,
      )}
    </ul>
    ${
      hidden > 1
        ? html`<button class="facet-more" type="button" data-facet-more aria-expanded="false">
            Show ${formatNumber(hidden)} more
          </button>`
        : ''
    }
  </div>`;
}

const ICON_CHEVRON = raw(
  '<svg class="icon filter-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
);

function sidebar(
  ctx: RenderContext,
  entries: ReadonlyArray<Entry>,
  intro: SafeHtml,
  current?: Group,
): SafeHtml {
  const without = (kind: GroupKind, facets: Array<Facet>): Array<Facet> =>
    current?.kind === kind ? facets.filter((facet) => facet.value !== current.key) : facets;
  const groups = [
    dateGroup(entries),
    facetGroup('type', 'Type', typeFacets(entries), entries.length),
    facetGroup('area', 'Subsystem', without('area', areaFacets(ctx, entries)), entries.length),
    facetGroup(
      'audience',
      'Audience',
      without('audience', audienceFacets(ctx, entries)),
      entries.length,
    ),
  ].filter((group) => group.value.length > 0);
  return html`<aside class="sidebar">
    <div class="sidebar-intro">${intro}</div>
    <div class="sidebar-tools" role="search" aria-label="Filter changes">
      <label class="search">
        ${ICON_SEARCH}
        <span class="visually-hidden">Search changes</span>
        <input
          type="search"
          name="q"
          placeholder="Search changes"
          autocomplete="off"
          spellcheck="false"
          data-search-input
        />
        <kbd class="search-key" aria-hidden="true">/</kbd>
      </label>
      ${
        groups.length > 0
          ? html`<details class="filter-panel" open data-filter-panel>
              <summary class="filter-summary">
                <span class="filter-title">Filter</span>
                <span class="filter-active" data-filter-active hidden></span>
                ${ICON_CHEVRON}
              </summary>
              <div class="filter-body">
                ${groups}
                <button class="filter-clear" type="button" data-clear-filters hidden>
                  Clear filters
                </button>
              </div>
            </details>`
          : ''
      }
      <p class="result-count" aria-live="polite" data-result-count></p>
      <p class="sidebar-links">
        ${
          ctx.feeds
            ? html`<a href="${href(ctx, 'feed.xml')}"
                >${ICON_FEED}<span>Get updates by feed</span></a
              >`
            : ''
        }
        <a href="${href(ctx, LLMS_PATH)}"><span>llms.txt</span></a>
      </p>
    </div>
  </aside>`;
}

function emptyState(): SafeHtml {
  return html`<section class="empty-state">
    <h2>Nothing has shipped yet</h2>
    <p>
      Merge a pull request, with a <code>.shiplog/</code> file or Claude writing its entry, or
      create an entry by hand with <code>npx shiplog new "Your change"</code>. It will show up here
      on the next build.
    </p>
  </section>`;
}

type View = 'timeline' | GroupKind;

const VIEW_LABELS: Record<View, string> = {
  timeline: 'Timeline',
  area: 'Subsystems',
  audience: 'Audiences',
};

function availableViews(ctx: RenderContext): Array<View> {
  const views: Array<View> = ['timeline'];
  if (ctx.views.areas) {
    views.push('area');
  }
  if (ctx.views.audiences) {
    views.push('audience');
  }
  return views;
}

function fitWord(text: string, extra = 0): string {
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));
  return `--fit-chars: ${String(longest + extra)}`;
}

function sticker(entries: ReadonlyArray<Entry>, scope?: string): SafeHtml {
  const oldest = entries.at(-1);
  if (!oldest) {
    return raw('');
  }
  const since = new Date(`${oldest.data.date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return html`<p class="sticker" aria-hidden="true">
    <span class="sticker-count">${formatNumber(entries.length)} shipped</span>
    <span class="sticker-note">${scope ? `in ${scope} · ` : ''}since ${since}</span>
  </p>`;
}

function viewNav(ctx: RenderContext, current: View): SafeHtml {
  const views = availableViews(ctx);
  if (views.length < 2) {
    return raw('');
  }
  return html`<nav class="view-nav" aria-label="View changes by">
    ${views.map(
      (view) =>
        html`<a
          class="view-link"
          href="${href(ctx, view === 'timeline' ? '' : GROUP_ROOTS[view])}"
          ${view === current ? html`aria-current="page"` : ''}
          >${VIEW_LABELS[view]}</a
        >`,
    )}
  </nav>`;
}

function heroStats(entries: ReadonlyArray<Entry>): SafeHtml {
  const latest = entries[0];
  if (!latest) {
    return raw('');
  }
  return html`<p class="hero-stats">
    <span>${plural(entries.length, 'change')}</span>
    <span>${plural(groupByDay(entries).length, 'ship day')}</span>
    <span
      >Last shipped <time datetime="${latest.data.date}">${formatDay(latest.data.date)}</time></span
    >
  </p>`;
}

function feedSection(
  ctx: RenderContext,
  entries: ReadonlyArray<Entry>,
  intro: SafeHtml,
  current?: Group,
): SafeHtml {
  if (entries.length === 0) {
    return html`<section class="hero wrap">${intro}</section>
      <div class="wrap">${emptyState()}</div>`;
  }
  return html`<div class="wrap feed-layout">
    ${sidebar(ctx, entries, intro, current)}
    <div class="timeline">
      <p class="since-visit" data-since hidden>
        <span class="since-dot" aria-hidden="true"></span><span data-since-text></span>
        <button class="since-toggle" type="button" data-only-new aria-pressed="false">
          Show only new
        </button>
      </p>
      <div class="feed" data-feed data-page-size="${ctx.config.pageSize}">
        ${groupByDay(entries).map(
          (group) =>
            html`<section class="day" data-day="${group.date}">
              <h2 class="day-label">
                <time datetime="${group.date}"
                  ><span class="day-date">${formatDay(group.date)}</span
                  ><span class="day-weekday">${formatWeekday(group.date)}</span></time
                >
              </h2>
              <div class="day-entries">${group.entries.map((entry) => entryCard(ctx, entry))}</div>
            </section>`,
        )}
      </div>
      <div class="feed-empty" data-feed-empty hidden>
        <p>No changes match these filters.</p>
        <button class="button" type="button" data-clear-filters>Clear filters</button>
      </div>
      <div class="feed-more">
        <button class="button" type="button" data-show-more hidden>Show more</button>
      </div>
    </div>
  </div>`;
}

export function indexPage(ctx: RenderContext, entries: ReadonlyArray<Entry>): string {
  const intro = html`${sticker(entries)}
    <h1 class="display" style="${fitWord(ctx.config.title)}">${ctx.config.title}</h1>
    ${ctx.config.description ? html`<p class="lede">${ctx.config.description}</p>` : ''}
    ${heroStats(entries)} ${viewNav(ctx, 'timeline')}`;
  const body = html`<main id="main">${feedSection(ctx, entries, intro)}</main>`;

  return layout(ctx, {
    title: ctx.config.title,
    description: ctx.config.description || `Changes shipped in ${ctx.config.title}.`,
    path: '',
    body,
    pageClass: 'page-index',
    view: 'timeline',
    structured: {
      '@type': 'CollectionPage',
      name: ctx.config.title,
      ...(ctx.config.description ? { description: ctx.config.description } : {}),
      url: publicUrl(ctx),
      ...(entries[0] ? { dateModified: entries[0].data.date } : {}),
      encoding: [
        {
          '@type': 'MediaObject',
          encodingFormat: 'application/json',
          contentUrl: publicUrl(ctx, API_PATH),
        },
        {
          '@type': 'MediaObject',
          encodingFormat: 'text/plain',
          contentUrl: publicUrl(ctx, LLMS_PATH),
        },
      ],
      mainEntity: {
        '@type': 'ItemList',
        itemListOrder: 'https://schema.org/ItemListOrderDescending',
        numberOfItems: entries.length,
        itemListElement: entries.slice(0, 50).map((entry, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: publicUrl(ctx, entryPath(entry)),
          name: entry.data.title,
        })),
      },
    },
  });
}

const OVERVIEW_COPY: Record<GroupKind, { title: string; lede: string }> = {
  area: {
    title: 'Subsystems',
    lede: 'What changed in each part of the system. A change that touches several areas is listed under each one.',
  },
  audience: {
    title: 'Audiences',
    lede: 'Who notices each change. A change that reaches several audiences is listed under each one.',
  },
};

const RECENT_PER_GROUP = 4;

function typeMix(entries: ReadonlyArray<Entry>): SafeHtml {
  const counts = CHANGE_TYPES.map(
    (type) => [type, entries.filter((entry) => entry.data.type === type).length] as const,
  ).filter(([, count]) => count > 0);
  const label = counts
    .map(([type, count]) => `${String(count)} ${CHANGE_TYPE_LABELS[type].toLowerCase()}`)
    .join(', ');
  return html`<div class="type-mix" role="img" aria-label="${label}">
    ${counts.map(
      ([type, count]) =>
        html`<span
          class="type-mix-segment"
          data-type="${type}"
          style="--w:${((count / entries.length) * 100).toFixed(2)}"
          title="${CHANGE_TYPE_LABELS[type]}: ${count}"
        ></span>`,
    )}
  </div>`;
}

function groupDot(ctx: RenderContext, group: Group): SafeHtml {
  return group.kind === 'area'
    ? html`<span
        class="dot"
        aria-hidden="true"
        style="--c:${areaColor(ctx.areaColors, group.key)}"
      ></span>`
    : html`<span class="dot" aria-hidden="true" data-audience="${group.key}"></span>`;
}

function groupColor(ctx: RenderContext, group: Group): string | undefined {
  return group.kind === 'area' ? areaColor(ctx.areaColors, group.key) : undefined;
}

function groupActivity(ctx: RenderContext, group: Group, size: 'small' | 'large'): SafeHtml {
  if (!ctx.latest) {
    return raw('');
  }
  const color = groupColor(ctx, group);
  return html`<div
    class="group-activity"
    ${group.kind === 'audience' ? html`data-audience="${group.key}"` : ''}
  >
    ${activityChart(weeklyActivity(group.entries, ctx.latest), color ? { color, size } : { size })}
  </div>`;
}

function groupCard(ctx: RenderContext, group: Group): SafeHtml {
  const link = href(ctx, groupPath(group));
  const latest = group.entries[0];
  const count = group.entries.length;
  const churn =
    group.kind === 'area'
      ? footprintTotals(
          group.entries.flatMap((entry) =>
            entry.data.footprint.filter((area) => area.area === group.key),
          ),
        )
      : undefined;
  return html`<article class="group-card" aria-labelledby="group-${group.kind}-${group.slug}">
    <header class="group-head">
      <div class="group-heading">
        <h2 class="group-title" id="group-${group.kind}-${group.slug}">
          <a href="${link}">${groupDot(ctx, group)}${group.label}</a>
        </h2>
        <p class="group-meta">
          <span>${plural(count, 'change')}</span>
          ${
            churn
              ? html`<span class="delta"
                  ><span class="add">+${formatNumber(churn.additions)}</span>
                  <span class="del">−${formatNumber(churn.deletions)}</span></span
                >`
              : ''
          }
        </p>
      </div>
      ${groupActivity(ctx, group, 'small')}
    </header>
    ${typeMix(group.entries)}
    <ul class="group-recent">
      ${group.entries.slice(0, RECENT_PER_GROUP).map(
        (entry) =>
          html`<li data-type="${entry.data.type}">
            <span class="dot" aria-hidden="true"></span>
            <a href="${href(ctx, entryPath(entry))}">${entry.data.title}</a>
            <time datetime="${entry.data.date}">${formatDay(entry.data.date)}</time>
          </li>`,
      )}
    </ul>
    <p class="group-foot">
      <a class="group-all" href="${link}"
        >${count === 1 ? 'View the change' : `All ${formatNumber(count)} changes`}
        ${ICON_ARROW_RIGHT}</a
      >
      ${latest ? html`<span class="group-last">Last <time datetime="${latest.data.date}">${formatDay(latest.data.date)}</time></span>` : ''}
    </p>
  </article>`;
}

export function overviewPage(
  ctx: RenderContext,
  kind: GroupKind,
  groups: ReadonlyArray<Group>,
  entries: ReadonlyArray<Entry>,
): string {
  const copy = OVERVIEW_COPY[kind];
  const body = html`<main id="main">
    <section class="hero wrap">
      <h1 class="display" style="${fitWord(copy.title)}">${copy.title}</h1>
      <p class="lede">${copy.lede}</p>
      ${heroStats(entries)} ${viewNav(ctx, kind)}
    </section>
    <div class="wrap">
      <div class="group-grid">${groups.map((group) => groupCard(ctx, group))}</div>
    </div>
  </main>`;
  return layout(ctx, {
    title: copy.title,
    description: copy.lede,
    path: GROUP_ROOTS[kind],
    body,
    pageClass: 'page-overview',
    view: kind,
  });
}

export function groupPage(ctx: RenderContext, group: Group): string {
  const copy = OVERVIEW_COPY[group.kind];
  const intro = html`<nav class="crumbs" aria-label="Breadcrumb">
      <a href="${href(ctx)}">All changes</a><span aria-hidden="true">/</span
      ><a href="${href(ctx, GROUP_ROOTS[group.kind])}">${copy.title}</a>
    </nav>
    ${sticker(group.entries, group.label)}
    <h1 class="display group-display" style="${fitWord(group.label, 1)}">
      ${groupDot(ctx, group)}${group.label}
    </h1>
    ${heroStats(group.entries)} ${groupActivity(ctx, group, 'large')}`;
  const body = html`<main id="main">${feedSection(ctx, group.entries, intro, group)}</main>`;
  return layout(ctx, {
    title: group.label,
    description: `${plural(group.entries.length, 'change')} in ${group.label}.`,
    path: groupPath(group),
    body,
    pageClass: 'page-group',
    view: group.kind,
  });
}

function pagerLink(
  ctx: RenderContext,
  entry: Entry | undefined,
  direction: 'newer' | 'older',
): SafeHtml {
  if (!entry) {
    return html`<span class="pager-spacer"></span>`;
  }
  return html`<a
    class="pager-link pager-${direction}"
    href="${href(ctx, entryPath(entry))}"
    rel="${direction === 'newer' ? 'prev' : 'next'}"
  >
    <span class="pager-dir"
      >${direction === 'newer' ? html`${ICON_ARROW_LEFT} Newer` : html`Older ${ICON_ARROW_RIGHT}`}</span
    >
    <span class="pager-title">${entry.data.title}</span>
  </a>`;
}

export function entryPage(
  ctx: RenderContext,
  entry: Entry,
  newer: Entry | undefined,
  older: Entry | undefined,
): string {
  const { data } = entry;
  const opening = firstParagraph(entry.body);
  const repeatsBody = opening.startsWith(data.summary.replace(/…$/, ''));
  const body = html`<main id="main" class="wrap narrow">
    <nav class="crumbs crumbs-entry" aria-label="Breadcrumb">
      <a href="${href(ctx)}#${entry.slug}">${ICON_ARROW_LEFT}<span>All changes</span></a>
      <span class="crumb-actions">
        <button
          class="crumb-alt"
          type="button"
          data-copy-markdown="${href(ctx, entryMarkdownPath(entry))}"
          hidden
        >
          Copy as Markdown
        </button>
        <a class="crumb-alt" href="${href(ctx, entryMarkdownPath(entry))}" type="text/markdown"
          >View as Markdown</a
        >
      </span>
    </nav>
    <article class="entry-detail" data-type="${data.type}">
      <header class="detail-head">
        ${badges(entry)}
        <h1 class="detail-title">${data.title}</h1>
        ${repeatsBody ? '' : html`<p class="lede">${data.summary}</p>`} ${factList(ctx, entry)}
        ${tagList(entry)}
      </header>
      ${
        data.visuals.length > 0
          ? html`<section class="detail-visuals" id="visuals" aria-label="Visuals">
              ${data.visuals.map((visual, index) =>
                visualBlock(ctx, visual, { eager: index === 0, linked: true }),
              )}
            </section>`
          : ''
      }
      ${entry.body ? html`<div class="prose">${renderMarkdown(entry.body, ctx.base)}</div>` : ''}
      ${footprintDetail(ctx, data.footprint)}
    </article>
    ${
      newer || older
        ? html`<nav class="pager" aria-label="More changes">
            ${pagerLink(ctx, newer, 'newer')} ${pagerLink(ctx, older, 'older')}
          </nav>`
        : ''
    }
  </main>`;

  return layout(ctx, {
    title: data.title,
    description: data.summary,
    path: entryPath(entry),
    body,
    pageClass: 'page-entry',
    markdown: entryMarkdownPath(entry),
    structured: entryStructuredData(ctx, entry),
  });
}

function entryStructuredData(ctx: RenderContext, entry: Entry): Record<string, unknown> {
  const item = apiEntry(ctx, entry);
  return {
    '@type': 'TechArticle',
    headline: item.title,
    description: item.summary,
    datePublished: item.date,
    url: item.url,
    articleSection: item.typeLabel,
    keywords: [item.typeLabel, ...item.tags],
    about: item.areas,
    ...(item.authors.length > 0
      ? { author: item.authors.map((name) => ({ '@type': 'Person', name })) }
      : {}),
    ...(item.audiences.length > 0
      ? {
          audience: item.audiences.map((audience) => ({
            '@type': 'Audience',
            audienceType: AUDIENCE_LABELS[audience],
          })),
        }
      : {}),
    ...(item.pr ? { isBasedOn: item.pr.url } : {}),
    isPartOf: { '@type': 'CollectionPage', name: ctx.config.title, url: publicUrl(ctx) },
    encoding: {
      '@type': 'MediaObject',
      encodingFormat: 'text/markdown',
      contentUrl: item.markdownUrl,
    },
  };
}

export function notFoundPage(ctx: RenderContext): string {
  const body = html`<main id="main" class="wrap narrow not-found">
    <p class="not-found-code" aria-hidden="true">404</p>
    <h1 class="display">This page didn’t ship</h1>
    <p class="lede">The change you’re looking for may have been renamed or never existed.</p>
    <p><a class="button" href="${href(ctx)}">Back to all changes</a></p>
  </main>`;
  return layout(ctx, {
    title: 'Not found',
    description: 'Page not found.',
    path: '404.html',
    body,
    pageClass: 'page-404',
    noindex: true,
  });
}

export function favicon(accent: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="${accent}"/><path d="M9 11.5h14M9 16h9.5M9 20.5h5.5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/></svg>\n`;
}
