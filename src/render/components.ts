import { entryAudiences } from '../audience.js';
import type { Config } from '../config.js';
import {
  AUDIENCE_LABELS,
  CHANGE_TYPE_LABELS,
  isCompare,
  isDiagram,
  pullRequestRef,
  STAGE_LABELS,
} from '../schema.js';
import type {
  ChangeType,
  CompareVisual,
  DiagramVisual,
  Entry,
  FootprintArea,
  ImageVisual,
  Stage,
  Visual,
} from '../schema.js';
import { resolveAsset } from './assets.js';
import { diagramSource } from './diagram.js';
import { formatDay, formatNumber, plural, shortSha } from './format.js';
import { html, raw } from './html.js';
import type { SafeHtml } from './html.js';
import { areaColor } from './palette.js';

function signed(sign: '+' | '−', value: number): string {
  return value === 0 ? '0' : `${sign}${formatNumber(value)}`;
}

export interface RenderContext {
  readonly config: Config;
  readonly base: string;
  readonly url: string | undefined;
  readonly version: string;
  readonly generator: string;
  readonly feeds: boolean;
  readonly areaColors: ReadonlyMap<string, string>;
  readonly areaSlugs: ReadonlyMap<string, string>;
  readonly latest: string | undefined;
  readonly views: { readonly areas: boolean; readonly audiences: boolean };
}

export function areaHref(ctx: RenderContext, area: string): string | undefined {
  const slug = ctx.areaSlugs.get(area);
  return ctx.views.areas && slug ? href(ctx, `areas/${slug}/`) : undefined;
}

export function href(ctx: RenderContext, path = ''): string {
  return `${ctx.base}${path.replace(/^\/+/, '')}`;
}

export function entryPath(entry: Entry): string {
  return `entries/${entry.slug}/`;
}

export function typeBadge(type: ChangeType): SafeHtml {
  return html`<span class="badge badge-type" data-type="${type}"
    ><span class="dot" aria-hidden="true"></span>${CHANGE_TYPE_LABELS[type]}</span
  >`;
}

export function stageBadge(stage: Stage | undefined): SafeHtml {
  if (!stage) {
    return raw('');
  }
  return html`<span class="badge badge-stage" data-stage="${stage}">${STAGE_LABELS[stage]}</span>`;
}

export function badges(entry: Entry): SafeHtml {
  return html`<div class="badges">
    ${typeBadge(entry.data.type)}${stageBadge(entry.data.stage)}
  </div>`;
}

export function authorList(ctx: RenderContext, entry: Entry, linked: boolean): SafeHtml {
  const isGitHub = linked && ctx.config.repo !== undefined;
  return html`${entry.data.authors.map((author, index) => {
    const name = author.replace(/^@/, '');
    const label = `@${name}`;
    const separator = index > 0 ? ', ' : '';
    return isGitHub
      ? html`${separator}<a href="https://github.com/${encodeURIComponent(name)}">${label}</a>`
      : html`${separator}${label}`;
  })}`;
}

function churn(area: FootprintArea): number {
  return area.additions + area.deletions;
}

export interface FootprintTotals {
  readonly files: number;
  readonly additions: number;
  readonly deletions: number;
}

export function footprintTotals(footprint: ReadonlyArray<FootprintArea>): FootprintTotals {
  return footprint.reduce(
    (sum, area) => ({
      files: sum.files + area.files,
      additions: sum.additions + area.additions,
      deletions: sum.deletions + area.deletions,
    }),
    { files: 0, additions: 0, deletions: 0 },
  );
}

function sortedFootprint(footprint: ReadonlyArray<FootprintArea>): Array<FootprintArea> {
  return [...footprint].sort((a, b) => churn(b) - churn(a) || a.area.localeCompare(b.area));
}

function footprintLabel(footprint: ReadonlyArray<FootprintArea>): string {
  const totals = footprintTotals(footprint);
  return `Change footprint: ${plural(footprint.length, 'area')}, ${plural(totals.files, 'file')}, ${formatNumber(totals.additions)} additions, ${formatNumber(totals.deletions)} deletions`;
}

function delta(additions: number, deletions: number): SafeHtml {
  return html`<span class="delta"
    ><span class="add">+${formatNumber(additions)}</span>
    <span class="del">−${formatNumber(deletions)}</span></span
  >`;
}

export function footprintBar(
  ctx: RenderContext,
  footprint: ReadonlyArray<FootprintArea>,
): SafeHtml {
  const areas = sortedFootprint(footprint);
  const total = areas.reduce((sum, area) => sum + churn(area), 0);
  const segments = areas.map((area) => {
    const share = total === 0 ? 100 / areas.length : (churn(area) / total) * 100;
    const width = Math.max(share, 1.5).toFixed(2);
    return html`<span
      class="footprint-segment"
      style="--c:${areaColor(ctx.areaColors, area.area)};--w:${width}"
      title="${area.area} · +${formatNumber(area.additions)} −${formatNumber(area.deletions)} · ${plural(area.files, 'file')}"
    ></span>`;
  });
  return html`<div class="footprint-bar" role="img" aria-label="${footprintLabel(areas)}">
    ${segments}
  </div>`;
}

export function footprintCompact(
  ctx: RenderContext,
  footprint: ReadonlyArray<FootprintArea>,
): SafeHtml {
  if (footprint.length === 0) {
    return raw('');
  }
  const areas = sortedFootprint(footprint);
  const totals = footprintTotals(areas);
  const shown = areas.slice(0, 3);
  const hidden = areas.length - shown.length;
  return html`<div class="entry-stripe">${footprintBar(ctx, areas)}</div>
    <div class="entry-foot">
      <ul class="footprint-legend" aria-label="Areas">
        ${shown.map(
          (area) =>
            html`<li>
              <span
                class="swatch"
                aria-hidden="true"
                style="--c:${areaColor(ctx.areaColors, area.area)}"
              ></span
              >${area.area}
            </li>`,
        )}
        ${hidden > 0 ? html`<li class="more-areas">+${hidden}</li>` : ''}
      </ul>
      <span class="footprint-totals"
        >${plural(totals.files, 'file')} ${delta(totals.additions, totals.deletions)}</span
      >
    </div>`;
}

export function footprintDetail(
  ctx: RenderContext,
  footprint: ReadonlyArray<FootprintArea>,
): SafeHtml {
  if (footprint.length === 0) {
    return raw('');
  }
  const areas = sortedFootprint(footprint);
  const totals = footprintTotals(areas);
  const total = totals.additions + totals.deletions;
  return html`<section class="footprint-section" aria-labelledby="footprint-heading">
    <h2 id="footprint-heading" class="section-title">Footprint</h2>
    <p class="section-sub">Where this change landed in the system, weighted by lines changed.</p>
    ${footprintBar(ctx, areas)}
    <div class="table-scroll">
      <table class="footprint-table">
        <thead>
          <tr>
            <th scope="col">Area</th>
            <th scope="col" class="num">Files</th>
            <th scope="col" class="num">Added</th>
            <th scope="col" class="num">Removed</th>
            <th scope="col" class="num">Share</th>
          </tr>
        </thead>
        <tbody>
          ${areas.map(
            (area) =>
              html`<tr>
                <th scope="row">
                  <span class="swatch" style="--c:${areaColor(ctx.areaColors, area.area)}"></span
                  >${areaLink(ctx, area.area)}
                </th>
                <td class="num">${formatNumber(area.files)}</td>
                <td class="num add">${signed('+', area.additions)}</td>
                <td class="num del">${signed('−', area.deletions)}</td>
                <td class="num">
                  ${total === 0 ? '—' : `${Math.round((churn(area) / total) * 100)}%`}
                </td>
              </tr>`,
          )}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td class="num">${formatNumber(totals.files)}</td>
            <td class="num add">${signed('+', totals.additions)}</td>
            <td class="num del">${signed('−', totals.deletions)}</td>
            <td class="num">100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </section>`;
}

function compareVisual(ctx: RenderContext, visual: CompareVisual, eager: boolean): SafeHtml {
  const alt = visual.alt ?? visual.caption ?? 'Interface';
  const loading = eager ? 'eager' : 'lazy';
  return html`<figure class="visual visual-compare" style="--pos:50%">
    <div class="compare">
      <img
        class="compare-img compare-after"
        src="${resolveAsset(visual.after, ctx.base)}"
        alt="After: ${alt}"
        loading="${loading}"
        decoding="async"
      />
      <img
        class="compare-img compare-before"
        src="${resolveAsset(visual.before, ctx.base)}"
        alt="Before: ${alt}"
        loading="${loading}"
        decoding="async"
      />
      <span class="compare-tag compare-tag-before" aria-hidden="true">Before</span>
      <span class="compare-tag compare-tag-after" aria-hidden="true">After</span>
      <span class="compare-handle" aria-hidden="true"><span class="compare-knob"></span></span>
      <input
        class="compare-range"
        type="range"
        min="0"
        max="100"
        value="50"
        step="1"
        aria-label="Compare before and after: ${alt}"
        aria-valuetext="50% before"
      />
    </div>
    ${visual.caption ? html`<figcaption>${visual.caption}</figcaption>` : ''}
  </figure>`;
}

function imageVisual(
  ctx: RenderContext,
  visual: ImageVisual,
  eager: boolean,
  linked: boolean,
): SafeHtml {
  const src = resolveAsset(visual.src, ctx.base);
  const image = html`<img
    src="${src}"
    alt="${visual.alt ?? visual.caption ?? ''}"
    loading="${eager ? 'eager' : 'lazy'}"
    decoding="async"
  />`;
  return html`<figure class="visual visual-image">
    <div class="frame">${linked ? html`<a href="${src}">${image}</a>` : image}</div>
    ${visual.caption ? html`<figcaption>${visual.caption}</figcaption>` : ''}
  </figure>`;
}

function diagramVisual(visual: DiagramVisual): SafeHtml {
  const label = visual.alt ?? visual.caption ?? 'Diagram';
  const body =
    typeof visual.diagram === 'string'
      ? diagramSource(visual.diagram, label)
      : html`<div class="diagram-pair">
          <div class="diagram-side">
            <span class="diagram-label">Before</span>
            ${diagramSource(visual.diagram.before, `Before: ${label}`)}
          </div>
          <div class="diagram-side">
            <span class="diagram-label diagram-label-after">After</span>
            ${diagramSource(visual.diagram.after, `After: ${label}`)}
          </div>
        </div>`;
  return html`<figure class="visual visual-diagram">
    ${body} ${visual.caption ? html`<figcaption>${visual.caption}</figcaption>` : ''}
  </figure>`;
}

export function visualBlock(
  ctx: RenderContext,
  visual: Visual,
  options: { eager?: boolean; linked?: boolean } = {},
): SafeHtml {
  const eager = options.eager ?? false;
  if (isDiagram(visual)) {
    return diagramVisual(visual);
  }
  return isCompare(visual)
    ? compareVisual(ctx, visual, eager)
    : imageVisual(ctx, visual, eager, options.linked ?? false);
}

export function tagList(entry: Entry): SafeHtml {
  if (entry.data.tags.length === 0) {
    return raw('');
  }
  return html`<ul class="tags" aria-label="Tags">
    ${entry.data.tags.map((tag) => html`<li class="tag">${tag}</li>`)}
  </ul>`;
}

function areaLink(ctx: RenderContext, area: string): SafeHtml {
  const link = areaHref(ctx, area);
  return link ? html`<a href="${link}">${area}</a>` : html`${area}`;
}

function searchText(ctx: RenderContext, entry: Entry): string {
  return [
    ...entryAudiences(entry, ctx.config).map((audience) => AUDIENCE_LABELS[audience]),
    entry.data.title,
    entry.data.summary,
    entry.data.type,
    entry.data.stage ?? '',
    ...entry.data.tags,
    ...entry.data.authors,
    ...entry.data.footprint.map((area) => area.area),
    entry.data.pr ? pullRequestRef(entry.data.pr) : '',
  ]
    .join(' ')
    .toLowerCase()
    .replaceAll(/\s+/g, ' ')
    .trim();
}

export function entryCard(ctx: RenderContext, entry: Entry): SafeHtml {
  const { data } = entry;
  const link = href(ctx, entryPath(entry));
  const firstVisual = data.visuals[0];
  const extraVisuals = data.visuals.length - 1;
  return html`<article
    class="entry"
    id="${entry.slug}"
    data-type="${data.type}"
    data-areas="${JSON.stringify(data.footprint.map((area) => area.area))}"
    data-audiences="${JSON.stringify(entryAudiences(entry, ctx.config))}"
    data-search="${searchText(ctx, entry)}"
    aria-labelledby="${entry.slug}-title"
  >
    <header class="entry-head">
      ${badges(entry)}
      <p class="entry-meta">
        ${data.pr ? html`<span>${pullRequestRef(data.pr)}</span>` : ''}
        ${data.authors.length > 0 ? html`<span>${authorList(ctx, entry, false)}</span>` : ''}
      </p>
    </header>
    <h3 class="entry-title" id="${entry.slug}-title"><a href="${link}">${data.title}</a></h3>
    <p class="entry-summary">${data.summary}</p>
    ${
      firstVisual
        ? html`<div class="entry-visual">
            ${visualBlock(ctx, firstVisual)}
            ${
              extraVisuals > 0
                ? html`<a class="more-visuals" href="${link}#visuals"
                    >+${plural(extraVisuals, 'more visual')}</a
                  >`
                : ''
            }
          </div>`
        : ''
    }
    ${footprintCompact(ctx, data.footprint)}
  </article>`;
}

export function factList(ctx: RenderContext, entry: Entry): SafeHtml {
  const { data } = entry;
  const commitUrl =
    data.commit && ctx.config.repo
      ? `https://github.com/${ctx.config.repo}/commit/${data.commit}`
      : undefined;
  const facts: Array<{ label: string; value: SafeHtml }> = [
    {
      label: 'Shipped',
      value: html`<time datetime="${data.date}">${formatDay(data.date)}</time>`,
    },
  ];
  if (data.pr) {
    facts.push({
      label: 'Pull request',
      value: data.pr.title
        ? html`<a href="${data.pr.url}">${pullRequestRef(data.pr)}</a> ${data.pr.title}`
        : html`<a href="${data.pr.url}">${pullRequestRef(data.pr)}</a>`,
    });
  }
  if (data.commit) {
    facts.push({
      label: 'Commit',
      value: commitUrl
        ? html`<a href="${commitUrl}"><code>${shortSha(data.commit)}</code></a>`
        : html`<code>${shortSha(data.commit)}</code>`,
    });
  }
  const audiences = ctx.views.audiences ? entryAudiences(entry, ctx.config) : [];
  if (audiences.length > 0) {
    facts.push({
      label: 'Affects',
      value: html`${audiences.map(
        (audience, index) =>
          html`${index > 0 ? ', ' : ''}<a href="${href(ctx, `audiences/${audience}/`)}"
              >${AUDIENCE_LABELS[audience]}</a
            >`,
      )}`,
    });
  }
  if (data.authors.length > 0) {
    facts.push({
      label: data.authors.length === 1 ? 'Author' : 'Authors',
      value: authorList(ctx, entry, true),
    });
  }
  return html`<dl class="facts">
    ${facts.map(
      (fact) =>
        html`<div class="fact">
          <dt>${fact.label}</dt>
          <dd>${fact.value}</dd>
        </div>`,
    )}
  </dl>`;
}
