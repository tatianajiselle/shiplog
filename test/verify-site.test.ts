import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config.js';
import { renderSite } from '../src/render/site.js';
import type { OutputFile } from '../src/render/site.js';
import { frontmatterSchema } from '../src/schema.js';
import type { Entry, FrontmatterInput } from '../src/schema.js';
import { SITE_ASSETS } from '../src/build.js';
import { verifySite } from '../src/verify-site.js';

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

const ENTRIES = [
  entry(
    '2026-12-02-boards',
    {
      tags: ['boards'],
      footprint: [
        { area: 'Web app', files: 2, additions: 10, deletions: 1 },
        { area: 'API', files: 1, additions: 3, deletions: 0 },
      ],
      visuals: [{ before: 'media/before.png', after: 'media/after.png' }],
    },
    '## Behavior change\n\nSee ![chart](media/chart.png) and [the timeline](./).\n\n```md\n[not](checked)\n```',
  ),
  entry('2026-11-30-fix', { date: '2026-11-30', type: 'fix' }),
];

const MEDIA = ['media/before.png', 'media/after.png', 'media/chart.png'];
const ASSETS = SITE_ASSETS;

function render(base: string, url?: string): Array<OutputFile> {
  return renderSite({
    entries: ENTRIES,
    config: parseConfig({
      title: 'Test log',
      repo: 'acme/orbit',
      areas: [
        { name: 'Web app', match: ['web/**'], audience: ['users'] },
        { name: 'API', match: ['api/**'], audience: ['developers'] },
      ],
    }),
    base,
    url,
    version: 'abc123',
    generator: 'shiplog test',
  });
}

function verify(files: Array<OutputFile>, base = '/', url?: string, media = MEDIA): Array<string> {
  return verifySite(files, { base, url, extraPaths: [...ASSETS, ...media] });
}

function doctor(files: Array<OutputFile>, path: string, edit: (content: string) => string) {
  return files.map((file) =>
    file.path === path ? { ...file, content: edit(file.content) } : file,
  );
}

describe('verifySite', () => {
  it.each([
    ['/', undefined],
    ['/', 'https://acme.dev'],
    ['/log/', undefined],
    ['/log/', 'https://acme.dev/log'],
  ])('finds no problems in a freshly rendered site (base %s, url %s)', (base, url) => {
    expect(verify(render(base, url), base, url)).toEqual([]);
  });

  it('reports a broken link in an html page', () => {
    const files = doctor(render('/'), 'index.html', (content) =>
      content.replace('</main>', '<a href="/entries/missing/">gone</a></main>'),
    );
    expect(verify(files)).toEqual(['index.html: broken link "/entries/missing/"']);
  });

  it('reports links that leave the base path', () => {
    const files = doctor(render('/log/'), 'index.html', (content) =>
      content.replace('</main>', '<a href="/elsewhere/">x</a></main>'),
    );
    expect(verify(files, '/log/')).toEqual([
      'index.html: link "/elsewhere/" points outside the site',
    ]);
  });

  it('reports a broken link in a markdown file and ignores code', () => {
    const files = doctor(
      render('/'),
      'llms.txt',
      (content) => `${content}\n- [Gone](/entries/gone.md)\n\n\`[code](skip.md)\`\n`,
    );
    expect(verify(files)).toEqual(['llms.txt: broken link "/entries/gone.md"']);
  });

  it('reports media referenced by an entry that is not in the media folder', () => {
    const problems = verify(render('/'), '/', undefined, ['media/before.png', 'media/after.png']);
    expect(problems).toContain(
      'entries/2026-12-02-boards/index.html: broken link "/media/chart.png"',
    );
    expect(problems).toContain('entries/2026-12-02-boards.md: broken link "/media/chart.png"');
    expect(problems.every((problem) => problem.includes('/media/chart.png'))).toBe(true);
  });

  it('reports a JSON-LD block that does not parse', () => {
    const files = doctor(render('/'), 'entries/2026-11-30-fix/index.html', (content) =>
      content.replace(
        '<script type="application/ld+json">{',
        '<script type="application/ld+json">{,',
      ),
    );
    expect(verify(files)).toEqual([
      'entries/2026-11-30-fix/index.html: JSON-LD block 1 is not valid JSON',
    ]);
  });

  it('reports changelog.json that is malformed or breaks its schema', () => {
    const broken = doctor(render('/'), 'changelog.json', () => '{');
    expect(verify(broken)[0]).toMatch(/^changelog\.json: invalid JSON/);

    const invalid = doctor(render('/'), 'changelog.json', (content) => {
      const data = JSON.parse(content) as { version: number; entries: Array<{ type: string }> };
      data.version = 2;
      if (data.entries[0]) {
        data.entries[0].type = 'chore';
      }
      return JSON.stringify(data);
    });
    const problems = verify(invalid);
    expect(problems.some((problem) => problem.startsWith('changelog.json: version'))).toBe(true);
    expect(problems.some((problem) => problem.startsWith('changelog.json: entries.0.type'))).toBe(
      true,
    );

    const missing = render('/').filter((file) => file.path !== 'changelog.json');
    const gone = verify(missing);
    expect(gone[0]).toBe('changelog.json: missing');
    expect(gone).toContain('index.html: broken link "/changelog.json"');
  });

  it('checks the urls inside changelog.json', () => {
    const files = doctor(render('/'), 'changelog.json', (content) =>
      content.replace(
        '"markdownUrl": "/entries/2026-11-30-fix.md"',
        '"markdownUrl": "/entries/nope.md"',
      ),
    );
    expect(verify(files)).toEqual(['changelog.json: broken link "/entries/nope.md"']);
  });
});
