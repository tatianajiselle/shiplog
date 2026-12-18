import { describe, expect, it } from 'vitest';
import { changelogApiSchema } from '../src/api.js';
import { parseConfig } from '../src/config.js';
import { rebaseMarkdown, shiftHeadings } from '../src/render/agents.js';
import { renderSite } from '../src/render/site.js';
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

const CONFIG = {
  title: 'Test log',
  description: 'What shipped in Orbit.',
  repo: 'acme/orbit',
  areas: [
    { name: 'Web app', match: ['web/**'], audience: ['users'] },
    { name: 'API', match: ['api/**'], audience: ['developers'] },
  ],
};

function render(entries: Array<Entry>, options: { base?: string; url?: string } = {}) {
  const files = renderSite({
    entries,
    config: parseConfig(CONFIG),
    base: options.base ?? '/',
    url: options.url,
    version: 'abc123',
    generator: 'shiplog test',
  });
  const get = (path: string) => {
    const file = files.find((candidate) => candidate.path === path);
    if (!file) {
      throw new Error(`missing ${path}`);
    }
    return file.content;
  };
  return { files, get };
}

const URL = 'https://acme.dev/log';

const entries = [
  entry(
    '2026-12-02-boards',
    {
      title: 'Boards load [twice] as fast',
      type: 'improvement',
      tags: ['boards', 'performance'],
      authors: ['@ana'],
      pr: { number: 12, url: 'https://github.com/acme/orbit/pull/12' },
      commit: 'abcdef1234',
      footprint: [
        { area: 'API', files: 2, additions: 10, deletions: 4 },
        { area: 'Web app', files: 5, additions: 120, deletions: 30 },
      ],
      visuals: [
        { before: 'media/before.png', after: './media/after.png', alt: 'Board' },
        { diagram: { before: 'graph LR\n  A --> B', after: 'graph LR\n  A --> C' } },
      ],
    },
    [
      '## Behavior change',
      '',
      'See [the guide](docs/boards.md) and ![chart](media/chart.png).',
      '',
      '`[not](a-link)` stays as written.',
      '',
      '```ts',
      'const x = "[keep](raw)";',
      '```',
      '',
      '[ref]: media/ref.png',
    ].join('\n'),
  ),
  entry('2026-11-30-docs', { date: '2026-11-30', type: 'fix', summary: 'Typos.\nFixed.' }),
];

describe('agent outputs', () => {
  it('publishes llms.txt with absolute links to every format and change', () => {
    const llms = render(entries, { url: URL }).get('llms.txt');
    expect(llms).toMatch(
      /^# Test log\n\n> What shipped in Orbit\. 2 changes, 2026-11-30 to 2026-12-02/,
    );
    expect(llms).toContain(`- [changelog.json](${URL}/changelog.json)`);
    expect(llms).toContain(`- [changelog.schema.json](${URL}/changelog.schema.json)`);
    expect(llms).toContain(`- [llms-full.txt](${URL}/llms-full.txt)`);
    expect(llms).toContain(`- [Atom feed](${URL}/feed.xml)`);
    expect(llms).toContain(
      `- [Boards load \\[twice\\] as fast](${URL}/entries/2026-12-02-boards.md): 2026-12-02 · Improvement · Why it matters.`,
    );
    expect(llms).toContain('· Bug fix · Typos. Fixed.');
    expect(llms).toContain(`## Subsystems\n\n- [Web app](${URL}/areas/web-app/): 1 change`);
    expect(llms).toContain(`- [End users](${URL}/audiences/users/): 1 change`);
    expect(llms).not.toContain('## Optional');
  });

  it('moves changes past the first hundred into an optional section', () => {
    const many = Array.from({ length: 102 }, (_, index) =>
      entry(`2026-01-01-change-${String(index)}`, { date: '2026-01-01' }),
    );
    const llms = render(many).get('llms.txt');
    const optional = llms.split('## Optional')[1] ?? '';
    expect(optional.match(/^- \[/gm)).toHaveLength(2);
  });

  it('publishes changelog.json that validates against its own schema', () => {
    const { get } = render(entries, { url: URL });
    const api = changelogApiSchema.parse(JSON.parse(get('changelog.json')));
    expect(api.$schema).toBe(`${URL}/changelog.schema.json`);
    expect(api.count).toBe(2);
    expect(api.updated).toBe('2026-12-02');
    expect(api.types.map((type) => type.id)).toEqual(['fix', 'improvement']);
    expect(api.areas.map((area) => [area.label, area.audiences, area.url])).toEqual([
      ['Web app', ['users'], `${URL}/areas/web-app/`],
      ['API', ['developers'], `${URL}/areas/api/`],
    ]);
    expect(api.audiences.map((group) => group.id)).toEqual(['users', 'developers', 'none']);

    const [first] = api.entries;
    expect(first).toMatchObject({
      id: '2026-12-02-boards',
      url: `${URL}/entries/2026-12-02-boards/`,
      markdownUrl: `${URL}/entries/2026-12-02-boards.md`,
      type: 'improvement',
      typeLabel: 'Improvement',
      audiences: ['users', 'developers'],
      areas: ['Web app', 'API'],
      pr: { number: 12, url: 'https://github.com/acme/orbit/pull/12' },
      visuals: [
        {
          kind: 'compare',
          before: `${URL}/media/before.png`,
          after: `${URL}/media/after.png`,
          alt: 'Board',
        },
        { kind: 'diagram-compare', language: 'mermaid', before: 'graph LR\n  A --> B' },
      ],
    });
    expect(first?.body).toContain(`[the guide](${URL}/docs/boards.md)`);
    expect(first?.body).toContain(`![chart](${URL}/media/chart.png)`);
    expect(first?.body).toContain('`[not](a-link)`');
    expect(first?.body).toContain('const x = "[keep](raw)";');
    expect(first?.body).toContain(`[ref]: ${URL}/media/ref.png`);

    const schema = JSON.parse(get('changelog.schema.json')) as Record<string, unknown>;
    expect(schema).toMatchObject({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      $id: `${URL}/changelog.schema.json`,
      type: 'object',
    });
    expect(Object.keys(schema.properties as object)).toContain('entries');
  });

  it('writes a Markdown copy of each change next to its page', () => {
    const md = render(entries, { url: URL }).get('entries/2026-12-02-boards.md');
    expect(md).toMatch(
      /^# Boards load \[twice\] as fast\n\n> Why it matters\.\n\n- Date: 2026-12-02\n- Type: Improvement\n/,
    );
    expect(md).toContain('- Audience: End users, Developers');
    expect(md).toContain('- Areas: Web app (5 files, +120 −30); API (2 files, +10 −4)');
    expect(md).toContain('- Pull request: [#12](https://github.com/acme/orbit/pull/12)');
    expect(md).toContain(`- Web page: ${URL}/entries/2026-12-02-boards/`);
    expect(md).toContain(
      `Before: ![Board (before)](${URL}/media/before.png)\n\nAfter: ![Board (after)](${URL}/media/after.png)`,
    );
    expect(md).toContain('Before:\n\n```mermaid\ngraph LR\n  A --> B\n```');
    expect(md).toContain('## Behavior change');
    expect(render(entries, { url: URL }).get('entries/2026-11-30-docs.md')).toContain(
      '- Audience: Internal only',
    );
  });

  it('uses root-relative links when no site url is set', () => {
    const { get } = render(entries, { base: '/log/' });
    expect(get('llms.txt')).toContain('(/log/entries/2026-12-02-boards.md)');
    expect(get('llms.txt')).not.toContain('Atom feed');
    expect(get('entries/2026-12-02-boards.md')).toContain('![chart](/log/media/chart.png)');
    const api = changelogApiSchema.parse(JSON.parse(get('changelog.json')));
    expect(api.home).toBe('/log/');
  });

  it('collects every change into llms-full.txt under one title', () => {
    const full = render(entries, { url: URL }).get('llms-full.txt');
    expect(full.match(/^# /gm)).toHaveLength(1);
    expect(full).toContain('\n\n---\n\n## Boards load [twice] as fast\n');
    expect(full).toContain('### Behavior change');
    expect(full).toContain('## A change');
  });

  it('links pages to their machine-readable twins and embeds escaped JSON-LD', () => {
    const hostile = '</script><script>alert(1)</script>';
    const { get } = render([entry('2026-12-02-x', { title: hostile, summary: hostile })], {
      url: URL,
    });
    const page = get('entries/2026-12-02-x/index.html');
    expect(page).toMatch(
      /<link\s+rel="alternate"\s+type="text\/markdown"\s+href="\/entries\/2026-12-02-x\.md"/,
    );
    expect(page).toContain('href="/llms.txt"');
    expect(page).toContain('href="/changelog.json"');
    expect(page).toContain('View as Markdown');
    expect(page).not.toContain('<script>alert(1)');

    const block = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page)?.[1];
    const data = JSON.parse(block ?? '{}') as Record<string, unknown>;
    expect(data).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: hostile,
      url: `${URL}/entries/2026-12-02-x/`,
      encoding: { encodingFormat: 'text/markdown', contentUrl: `${URL}/entries/2026-12-02-x.md` },
    });

    const index = get('index.html');
    const list = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(index)?.[1];
    expect(JSON.parse(list ?? '{}')).toMatchObject({
      '@type': 'CollectionPage',
      mainEntity: { numberOfItems: 1, itemListElement: [{ position: 1, name: hostile }] },
    });
  });
});

describe('markdown helpers', () => {
  it('rebases relative targets outside code and keeps anchors, mail and absolute links', () => {
    const source = '[a](x.md) [b](#top) [c](mailto:a@b.c) [d](https://e.f/g) [e](<my file.md>)';
    expect(rebaseMarkdown(source, 'https://s.dev/')).toBe(
      '[a](https://s.dev/x.md) [b](#top) [c](mailto:a@b.c) [d](https://e.f/g) [e](<https://s.dev/my file.md>)',
    );
    expect(rebaseMarkdown('~~~\n[a](x.md)\n~~~\n[a](x.md)', '/')).toBe(
      '~~~\n[a](x.md)\n~~~\n[a](/x.md)',
    );
  });

  it('shifts headings outside fences and caps them at level six', () => {
    expect(shiftHeadings('# A\n```\n# not\n```\n###### B\n#tag', 1)).toBe(
      '## A\n```\n# not\n```\n###### B\n#tag',
    );
  });
});
