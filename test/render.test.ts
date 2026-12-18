import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config.js';
import { joinUrl, resolveAsset } from '../src/render/assets.js';
import { escapeHtml, html, raw } from '../src/render/html.js';
import { renderMarkdown } from '../src/render/markdown.js';
import { renderSite } from '../src/render/site.js';
import type { OutputFile } from '../src/render/site.js';
import { frontmatterSchema } from '../src/schema.js';
import type { Entry, FrontmatterInput } from '../src/schema.js';

function entry(slug: string, data: Partial<FrontmatterInput> = {}, body = ''): Entry {
  return {
    slug,
    file: `${slug}.md`,
    body,
    data: frontmatterSchema.parse({
      title: 'A change',
      date: '2026-12-02',
      type: 'feature',
      summary: 'Why it matters.',
      ...data,
    }),
  };
}

function render(
  entries: Array<Entry>,
  options: { base?: string; url?: string; config?: Record<string, unknown> } = {},
) {
  const files = renderSite({
    entries,
    config: parseConfig({ title: 'Test log', repo: 'acme/orbit', ...options.config }),
    base: options.base ?? '/',
    url: options.url,
    version: 'abc123',
    generator: 'shiplog test',
  });
  const get = (path: string) => files.find((file: OutputFile) => file.path === path)?.content;
  return { files, get };
}

describe('html', () => {
  it('escapes interpolations, flattens arrays and trusts raw()', () => {
    const value = '<script>"x"</script>';
    expect(html`<p title="${value}">${[value, 1, null, false]}${raw('<b>ok</b>')}</p>`.value).toBe(
      '<p title="&lt;script&gt;&quot;x&quot;&lt;/script&gt;">&lt;script&gt;&quot;x&quot;&lt;/script&gt;1<b>ok</b></p>',
    );
    expect(escapeHtml("'`&")).toBe('&#39;&#96;&amp;');
  });
});

describe('assets', () => {
  it('resolves relative paths against the base and neutralizes unsafe schemes', () => {
    expect(resolveAsset('media/a.png', '/repo/')).toBe('/repo/media/a.png');
    expect(resolveAsset('./media/a.png', '/')).toBe('/media/a.png');
    expect(resolveAsset('https://x.dev/a.png', '/repo/')).toBe('https://x.dev/a.png');
    expect(resolveAsset('javascript:alert(1)', '/')).toBe('#');
    expect(joinUrl('https://x.dev/log', 'entries/a/')).toBe('https://x.dev/log/entries/a/');
  });
});

describe('markdown', () => {
  it('escapes raw html and drops javascript links', () => {
    const out = renderMarkdown(
      '<img src=x onerror=alert(1)> [click](javascript:alert(1)) ![shot](media/s.png)',
      '/repo/',
    ).value;
    expect(out).not.toContain('<img src=x');
    expect(out).not.toContain('href="javascript:');
    expect(out).toContain('src="/repo/media/s.png"');
    expect(out).toContain('loading="lazy"');
  });

  it('renders mermaid fences as escaped diagram sources and leaves other fences alone', () => {
    const out = renderMarkdown(
      '```mermaid\nflowchart LR\n  A["<b>x</b>"] --> B\n```\n\n```ts\nconst a = 1;\n```',
      '/',
    ).value;
    expect(out).toContain('<pre class="diagram" role="img" aria-label="Diagram">');
    expect(out).toContain('A[&quot;&lt;b&gt;x&lt;/b&gt;&quot;] --&gt; B');
    expect(out).toContain('<code class="language-ts">');
  });
});

describe('renderSite', () => {
  const hostile = '"><script>alert(1)</script>';
  const entries = [
    entry(
      '2026-12-02-pr-9-hostile',
      {
        title: `Title ${hostile}`,
        summary: `Summary ${hostile}`,
        tags: ['search'],
        authors: [hostile],
        pr: { number: 9, url: 'https://github.com/acme/orbit/pull/9' },
        footprint: [
          { area: hostile, files: 1, additions: 3, deletions: 0 },
          { area: 'API', files: 1, additions: 1, deletions: 0 },
        ],
        audience: ['users'],
        visuals: [
          { before: 'media/b.png', after: 'media/a.png', caption: hostile, alt: hostile },
          { diagram: { before: hostile, after: hostile }, caption: hostile },
        ],
      },
      `## Behavior change\n\n${hostile}\n\n\`\`\`mermaid\n${hostile}\n\`\`\``,
    ),
    entry('2026-11-30-older', { date: '2026-11-30', type: 'fix' }),
  ];

  it('never emits injected markup from any entry field', () => {
    const { files } = render(entries, { url: 'https://acme.dev/log' });
    for (const file of files) {
      if (file.path === 'feed.json') {
        const feed = JSON.parse(file.content) as { items: Array<{ content_html: string }> };
        for (const item of feed.items) {
          expect(item.content_html).not.toContain('<script>');
        }
        continue;
      }
      if (!/\.(html|xml)$/.test(file.path)) {
        continue;
      }
      expect(file.content, file.path).not.toContain('<script>alert(1)</script>');
    }
  });

  it('writes index, entry pages, 404, favicon and feeds when a url is set', () => {
    const { files, get } = render(entries, { url: 'https://acme.dev/log' });
    const paths = files.map((file) => file.path).sort();
    expect(paths).toEqual(
      expect.arrayContaining([
        '404.html',
        'entries/2026-11-30-older/index.html',
        'entries/2026-12-02-pr-9-hostile/index.html',
        'feed.json',
        'feed.xml',
        'index.html',
        'sitemap.xml',
      ]),
    );
    expect(get('index.html')?.indexOf('pr-9-hostile')).toBeLessThan(
      get('index.html')?.indexOf('2026-11-30-older') ?? 0,
    );
    const feed = JSON.parse(get('feed.json') ?? '{}') as {
      version: string;
      items: Array<{ url: string }>;
    };
    expect(feed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(feed.items[0]?.url).toBe('https://acme.dev/log/entries/2026-12-02-pr-9-hostile/');
    expect(get('feed.xml')).toMatch(
      /^<\?xml version="1.0" encoding="utf-8"\?>\s*<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/,
    );
  });

  it('skips feeds without a url and prefixes every link with the base path', () => {
    const { files, get } = render(entries, { base: '/orbit/' });
    expect(files.some((file) => file.path.startsWith('feed'))).toBe(false);
    const index = get('index.html') ?? '';
    expect(index).toContain('href="/orbit/assets/style.css?v=abc123"');
    expect(index).toContain('href="/orbit/entries/2026-11-30-older/"');
    expect(index).not.toMatch(/(href|src)="\/(?!orbit\/)[a-z]/);
  });

  it('renders before and after diagrams side by side and points pages at the diagram script', () => {
    const { get } = render([
      entry('2026-12-02-flow', {
        visuals: [{ diagram: { before: 'graph LR\n  A --> B', after: 'graph LR\n  A --> C' } }],
      }),
    ]);
    const page = get('entries/2026-12-02-flow/index.html') ?? '';
    expect(page).toContain('class="diagram-pair"');
    expect(page).toMatch(/Before<\/span>[\s\S]*A --&gt; B[\s\S]*After<\/span>[\s\S]*A --&gt; C/);
    expect(page).toContain('name="shiplog-diagrams"');
    expect(page).toContain('cdn.jsdelivr.net/npm/mermaid@11');
  });

  it('adds subsystem and audience views that drill down to each group', () => {
    const shipped = [
      entry('2026-12-03-export', {
        date: '2026-12-03',
        footprint: [
          { area: 'API', files: 2, additions: 40, deletions: 4 },
          { area: 'Web app', files: 1, additions: 10, deletions: 2 },
        ],
      }),
      entry('2026-12-01-retry', {
        date: '2026-12-01',
        type: 'fix',
        audience: ['operators'],
        footprint: [{ area: 'API', files: 1, additions: 3, deletions: 1 }],
      }),
      entry('2026-11-30-docs', {
        date: '2026-11-30',
        footprint: [{ area: 'Docs', files: 1, additions: 3, deletions: 1 }],
      }),
    ];
    const { get, files } = render(shipped, {
      config: {
        areas: [
          { name: 'API', match: ['api/**'], audience: ['developers'] },
          { name: 'Web app', match: ['web/**'], audience: ['users'] },
          { name: 'Docs', match: ['docs/**'] },
        ],
      },
    });
    const paths = files.map((file) => file.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'areas/index.html',
        'areas/api/index.html',
        'areas/web-app/index.html',
        'audiences/index.html',
        'audiences/developers/index.html',
        'audiences/operators/index.html',
        'audiences/under-the-hood/index.html',
      ]),
    );

    const index = get('index.html') ?? '';
    expect(index).toContain('class="view-nav"');
    expect(index).toMatch(/href="\/areas\/"[^>]*>Subsystems/);
    expect(index).toContain('data-filter="audience"');
    expect(index).toContain('data-audiences="[&quot;users&quot;,&quot;developers&quot;]"');

    const overview = get('areas/index.html') ?? '';
    expect(overview.indexOf('>API<')).toBeLessThan(overview.indexOf('>Web app<'));
    expect(overview.indexOf('>Web app<')).toBeLessThan(overview.indexOf('>Docs<'));

    const api = get('areas/api/index.html') ?? '';
    expect(api).not.toMatch(/data-filter="area"\s+data-value="API"/);
    expect(api).toMatch(/data-filter="area"\s+data-value="Web app"/);
    expect(api).toContain('2026-12-03-export');
    expect(api).toContain('2026-12-01-retry');
    expect(api).not.toContain('id="2026-11-30-docs"');

    const operators = get('audiences/operators/index.html') ?? '';
    expect(operators).toContain('id="2026-12-01-retry"');
    expect(operators).not.toContain('id="2026-12-03-export"');
    expect(get('audiences/under-the-hood/index.html')).toContain('id="2026-11-30-docs"');

    const detail = get('entries/2026-12-03-export/index.html') ?? '';
    expect(detail).toContain('href="/areas/api/"');
    expect(detail).toMatch(/Affects[\s\S]*href="\/audiences\/users\/"/);
  });

  it('leaves out views that would have a single group or no audiences', () => {
    const { files, get } = render([
      entry('2026-12-02-one', {
        footprint: [{ area: 'API', files: 1, additions: 1, deletions: 0 }],
      }),
    ]);
    expect(files.some((file) => file.path.startsWith('areas/'))).toBe(false);
    expect(files.some((file) => file.path.startsWith('audiences/'))).toBe(false);
    expect(get('index.html')).not.toContain('class="view-nav"');
  });

  it('renders an empty state when nothing has shipped', () => {
    const { get } = render([]);
    expect(get('index.html')).toContain('Nothing has shipped yet');
  });
});
