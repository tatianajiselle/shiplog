import type { Config } from '../config.js';
import type { Entry } from '../schema.js';
import type { RenderContext } from './components.js';
import {
  API_PATH,
  API_SCHEMA_PATH,
  changelogJsonFile,
  changelogSchemaFile,
  entryMarkdown,
  entryMarkdownPath,
  LLMS_FULL_PATH,
  LLMS_PATH,
  llmsFullTxt,
  llmsTxt,
} from './agents.js';
import { atomFeed, jsonFeed, sitemap } from './feeds.js';
import { audiencesEnabled } from '../audience.js';
import { areaGroups, areaSlugs, audienceGroups, groupPath } from './groups.js';
import { entryPage, favicon, groupPage, indexPage, notFoundPage, overviewPage } from './pages.js';
import { buildAreaColors } from './palette.js';

export { resolveAsset } from './assets.js';

export interface RenderInput {
  entries: ReadonlyArray<Entry>;
  config: Config;
  base: string;
  url?: string | undefined;
  version: string;
  generator: string;
}

export interface OutputFile {
  path: string;
  content: string;
}

export function renderSite(input: RenderInput): Array<OutputFile> {
  const url = input.url?.replace(/\/+$/, '');
  const slugs = areaSlugs(
    input.entries.flatMap((entry) => entry.data.footprint.map((a) => a.area)),
  );
  const areas = areaGroups(
    input.entries,
    slugs,
    input.config.areas.map((area) => area.name),
  );
  const showAudiences = audiencesEnabled(input.config, input.entries);
  const audiences = showAudiences ? audienceGroups(input.entries, input.config) : [];
  const ctx: RenderContext = {
    config: input.config,
    base: input.base,
    url,
    version: input.version,
    generator: input.generator,
    feeds: url !== undefined,
    areaColors: buildAreaColors(input.entries, input.config),
    areaSlugs: slugs,
    latest: input.entries[0]?.data.date,
    views: { areas: areas.length >= 2, audiences: showAudiences && audiences.length > 0 },
  };
  const { entries } = input;

  const files: Array<OutputFile> = [
    { path: 'index.html', content: indexPage(ctx, entries) },
    { path: '404.html', content: notFoundPage(ctx) },
    { path: 'assets/favicon.svg', content: favicon(input.config.accent) },
    ...entries.map((entry, index) => ({
      path: `entries/${entry.slug}/index.html`,
      content: entryPage(ctx, entry, entries[index - 1], entries[index + 1]),
    })),
  ];

  const groups = [...(ctx.views.areas ? areas : []), ...(ctx.views.audiences ? audiences : [])];
  if (ctx.views.areas) {
    files.push({ path: 'areas/index.html', content: overviewPage(ctx, 'area', areas, entries) });
  }
  if (ctx.views.audiences) {
    files.push({
      path: 'audiences/index.html',
      content: overviewPage(ctx, 'audience', audiences, entries),
    });
  }
  for (const group of groups) {
    files.push({ path: `${groupPath(group)}index.html`, content: groupPage(ctx, group) });
  }

  const agentGroups = { areas, audiences };
  files.push(
    { path: LLMS_PATH, content: llmsTxt(ctx, entries, agentGroups) },
    { path: LLMS_FULL_PATH, content: llmsFullTxt(ctx, entries) },
    { path: API_PATH, content: changelogJsonFile(ctx, entries, agentGroups) },
    { path: API_SCHEMA_PATH, content: changelogSchemaFile(ctx) },
    ...entries.map((entry) => ({
      path: entryMarkdownPath(entry),
      content: entryMarkdown(ctx, entry),
    })),
  );

  if (url !== undefined) {
    const pages = [
      ...(ctx.views.areas ? ['areas/'] : []),
      ...(ctx.views.audiences ? ['audiences/'] : []),
      ...groups.map(groupPath),
    ];
    files.push(
      { path: 'feed.xml', content: atomFeed(ctx, url, entries) },
      { path: 'feed.json', content: jsonFeed(ctx, url, entries) },
      { path: 'sitemap.xml', content: sitemap(url, entries, pages) },
    );
  }

  return files;
}
