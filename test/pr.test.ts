import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  computeFootprint,
  OTHER_AREA,
  parseDirectives,
  parsePullRequest,
  parseTitle,
  pullRequestToEntry,
  typeFromLabels,
} from '../src/pr.js';
import type { Conversion } from '../src/pr.js';
import { ShiplogError } from '../src/errors.js';
import { config, pr } from './helpers.js';

const template = await readFile(new URL('./fixtures/pr-template.md', import.meta.url), 'utf8');

function entryOf(conversion: Conversion) {
  if (conversion.kind !== 'entry') {
    throw new Error(`expected entry, got skip: ${conversion.reason}`);
  }
  return conversion.entry;
}

describe('parseTitle', () => {
  it('strips conventional prefixes and keeps the scope as a tag', () => {
    expect(parseTitle('feat(search): instant results.')).toEqual({
      title: 'Instant results',
      prefixType: 'feature',
      scope: 'search',
      breaking: false,
    });
  });

  it('detects the breaking marker', () => {
    expect(parseTitle('refactor(api)!: drop v1 routes').breaking).toBe(true);
  });

  it('leaves unknown prefixes alone and drops a trailing PR reference', () => {
    expect(parseTitle('Note: tidy the footer (#12)')).toEqual({
      title: 'Note: tidy the footer',
      breaking: false,
    });
  });
});

describe('parseDirectives', () => {
  it('reads ticked checkboxes and key/value lines', () => {
    expect(
      parseDirectives(
        '- [ ] Feature\n- [x] Fix\n- [x] Beta\nTags: #auth, Billing  ui\nsummary: **Short** one\nskip: no',
      ),
    ).toEqual({
      type: 'fix',
      stage: 'beta',
      tags: ['auth', 'billing', 'ui'],
      summary: 'Short one',
      skip: false,
      warnings: [],
    });
  });

  it('warns on unknown values and multiple ticked types', () => {
    const directives = parseDirectives('- [x] Feature\n- [x] Fix\nstage: launched');
    expect(directives.type).toBe('feature');
    expect(directives.warnings).toHaveLength(2);
  });

  it('understands skip', () => {
    expect(parseDirectives('skip: true').skip).toBe(true);
    expect(parseDirectives('- [x] Skip changelog').skip).toBe(true);
  });
});

describe('typeFromLabels', () => {
  it('picks the most significant mapped label, ignoring case and type: prefixes', () => {
    const mapping = config().ingest.labels;
    expect(typeFromLabels(['Bug', 'type: Breaking'], mapping)).toBe('breaking');
    expect(typeFromLabels(['needs review'], mapping)).toBeUndefined();
  });
});

describe('computeFootprint', () => {
  const files = [
    { path: 'src/api/routes.ts', additions: 40, deletions: 10 },
    { path: 'src/api/auth.ts', additions: 5, deletions: 5 },
    { path: 'web/app.tsx', additions: 100, deletions: 0 },
    { path: 'README.md', additions: 1, deletions: 1 },
  ];

  it('groups by configured globs, sorts by churn, and collects the rest under Other', () => {
    const areas = [
      { name: 'API', match: ['src/api/**'] },
      { name: 'Web', match: ['web/**'] },
    ];
    expect(computeFootprint(files, areas)).toEqual([
      { area: 'Web', files: 1, additions: 100, deletions: 0 },
      { area: 'API', files: 2, additions: 45, deletions: 15 },
      { area: OTHER_AREA, files: 1, additions: 1, deletions: 1 },
    ]);
  });

  it('falls back to top-level directories', () => {
    expect(computeFootprint(files, []).map((area) => area.area)).toEqual(['web', 'src', 'root']);
  });

  it('caps the number of areas at eight', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      path: `d${i}/f.ts`,
      additions: 100 - i,
      deletions: 0,
    }));
    const footprint = computeFootprint(many, []);
    expect(footprint).toHaveLength(8);
    expect(footprint.at(-1)).toMatchObject({ area: OTHER_AREA, files: 5 });
  });
});

describe('pullRequestToEntry', () => {
  it('turns a templated pull request into a complete entry', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({
          body: template,
          files: [
            { path: 'src/search/cache.ts', additions: 80, deletions: 2 },
            { path: 'src/search/input.ts', additions: 12, deletions: 9 },
          ],
        }),
        config({ areas: [{ name: 'Search', match: ['src/search/**'] }] }),
      ),
    );

    expect(entry.filename).toBe('2026-12-02-pr-42-search-results-appear-while-you-type.md');
    expect(entry.warnings).toEqual([]);
    expect(entry.data).toMatchObject({
      title: 'Search results appear while you type',
      date: '2026-12-02',
      type: 'improvement',
      stage: 'beta',
      summary:
        'People abandon search when results take a second to show up. This makes results appear while typing so finding a project feels instant.',
      tags: ['search', 'perf'],
      authors: ['juno-hale'],
      pr: { number: 42, url: 'https://github.com/acme/orbit/pull/42' },
      commit: '9f8e7d6c5b4a',
      footprint: [{ area: 'Search', files: 2, additions: 92, deletions: 11 }],
    });
    expect(entry.data.visuals).toEqual([
      {
        before: 'https://github.com/user-attachments/assets/before-1',
        after: 'https://github.com/user-attachments/assets/after-1',
        alt: 'Instant results',
        caption: 'Search page',
      },
      { src: 'https://example.com/mobile.png', alt: 'Mobile layout' },
    ]);
    expect(entry.body).toContain('## Behavior change');
    expect(entry.body).toContain('## What changed');
    expect(entry.body).not.toContain('Testing');
    expect(entry.body).not.toContain('<!--');
    expect(entry.body).not.toContain('Changelog');
  });

  it('uses the whole description as the behavior change when no template is used', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({ body: 'Fixes the flaky login redirect.\n\nDetails here.' }),
        config(),
      ),
    );
    expect(entry.data.title).toBe('Fixes the flaky login redirect');
    expect(entry.data.summary).toBe('Details here.');
    expect(entry.body).toBe('## Behavior change\n\nDetails here.');
  });

  it('keeps only behavior change, why and what changed in the body of a templated pull request', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({
          body: '## Behavior change\n\nIt works now.\n\nIt used to fail.\n\n## Why\n\nIt did not.\n\n## What changed\n\n- One thing\n\n## Migration\n\nSteps.\n\n## Rollout\n\nFlag.\n\n## Notes\n\nMore.',
        }),
        config(),
      ),
    );
    expect(entry.body).toBe(
      '## Behavior change\n\nIt used to fail.\n\n## Why\n\nIt did not.\n\n## What changed\n\n- One thing',
    );
    expect(entry.data.title).toBe('It works now');
    expect(entry.data.summary).toBe('It used to fail.');
    expect(entry.data.pr?.title).toBe('Instant results while typing');
  });

  it('reads an Intent section as the behavior change', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({ body: '## Intent\n\nIt works now.\n\n## What changed\n\n- x' }),
        config(),
      ),
    );
    expect(entry.data.title).toBe('It works now');
    expect(entry.data.summary).toBe('x');
    expect(entry.body).toBe('## What changed\n\n- x');
  });

  it('keeps the PR title and warns when the behavior change has no short headline', () => {
    const long = 'Search results now appear while you type, '.repeat(4).trim();
    const entry = entryOf(
      pullRequestToEntry(pr({ body: `## Behavior change\n\n${long}` }), config()),
    );
    expect(entry.data.title).toBe('Instant results while typing');
    expect(entry.data.summary.startsWith('Search results now appear')).toBe(true);
    expect(entry.warnings.some((warning) => warning.includes('headline'))).toBe(true);
  });

  it('keeps the PR title and warns when the headline is more than one sentence', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({ body: '## Behavior change\n\nResults appear as you type. No more waiting.' }),
        config(),
      ),
    );
    expect(entry.data.title).toBe('Instant results while typing');
    expect(entry.data.summary).toBe('Results appear as you type. No more waiting.');
    expect(entry.warnings.some((warning) => warning.includes('one-sentence headline'))).toBe(true);
  });

  it('tags "No behavior change" as internal and summarises what changed instead', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({
          title: 'Split the parser module',
          body: '## Behavior change\n\nNo behavior change.\n\n## What changed\n\n- The parser lives in its own module',
        }),
        config(),
      ),
    );
    expect(entry.data.tags).toContain('internal');
    expect(entry.data.summary).toBe('The parser lives in its own module');
    expect(entry.body).toBe('## What changed\n\n- The parser lives in its own module');
    expect(entry.warnings.some((warning) => warning.includes('Behavior change'))).toBe(false);
  });

  it('keeps an optional Why section and falls back to it for the summary', () => {
    const entry = entryOf(
      pullRequestToEntry(pr({ body: '## Why\n\nLogins kept failing.' }), config()),
    );
    expect(entry.data.summary).toBe('Logins kept failing.');
    expect(entry.body).toBe('## Why\n\nLogins kept failing.');
    expect(entry.warnings.some((warning) => warning.includes('Behavior change'))).toBe(true);
  });

  it('warns when the behavior change is missing and the type is unknown', () => {
    const entry = entryOf(
      pullRequestToEntry(pr({ title: 'Update things', body: '## What changed\n- x' }), config()),
    );
    expect(entry.data.type).toBe('improvement');
    expect(entry.data.summary).toBe('x');
    expect(entry.warnings).toHaveLength(2);
  });

  it('applies type precedence: directive > breaking marker > labels > prefix', () => {
    const labels = [{ name: 'bug' }];
    const convert = (title: string, body = '') =>
      entryOf(pullRequestToEntry(pr({ title, body, labels }), config())).data.type;
    expect(convert('feat!: drop v1', '## Changelog\n- [x] Security')).toBe('security');
    expect(convert('feat!: drop v1')).toBe('breaking');
    expect(convert('feat: add v2')).toBe('fix');
    const perf = entryOf(pullRequestToEntry(pr({ title: 'perf: faster' }), config())).data;
    expect(perf.type).toBe('improvement');
    expect(perf.tags).toContain('performance');
  });

  it('turns mapped labels into tags and reads an audience directive', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({
          title: 'feat: bulk export',
          labels: [{ name: 'dependencies' }, { name: 'performance' }],
          body: '## Changelog\n\naudience: End users, ops, aliens',
        }),
        config(),
      ),
    );
    expect(entry.data.type).toBe('feature');
    expect(entry.data.tags).toEqual(expect.arrayContaining(['internal', 'performance']));
    expect(entry.data.audience).toEqual(['users', 'operators']);
    expect(entry.warnings.some((warning) => warning.includes('Unknown audience "aliens"'))).toBe(
      true,
    );
  });

  it('skips by label, directive and bot author', () => {
    expect(pullRequestToEntry(pr({ labels: [{ name: 'Skip-Changelog' }] }), config())).toEqual({
      kind: 'skip',
      reason: 'labelled "Skip-Changelog"',
    });
    expect(pullRequestToEntry(pr({ body: '## Changelog\nskip: yes' }), config()).kind).toBe('skip');
    expect(
      pullRequestToEntry(pr({ author: { login: 'app/dependabot', is_bot: true } }), config()).kind,
    ).toBe('skip');
  });

  it('refuses unmerged pull requests unless allowed', () => {
    const open = pr({ mergedAt: null, mergeCommit: null });
    expect(() => pullRequestToEntry(open, config())).toThrow(ShiplogError);
    const entry = entryOf(
      pullRequestToEntry(open, config(), { allowUnmerged: true, today: '2026-12-05' }),
    );
    expect(entry.data.date).toBe('2026-12-05');
    expect(entry.data.commit).toBeUndefined();
  });

  it('converts pasted html images in the body to markdown', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({ body: '## Intent\nWhy.\n\n## What changed\n<img alt="graph" src="https://x/g.png">' }),
        config(),
      ),
    );
    expect(entry.body).toContain('![graph](https://x/g.png)');
  });

  it('truncates long titles and summaries to schema limits', () => {
    const entry = entryOf(
      pullRequestToEntry(pr({ title: 'x '.repeat(200), body: 'word '.repeat(200) }), config()),
    );
    expect(entry.data.title.length).toBeLessThanOrEqual(160);
    expect(entry.data.summary.length).toBeLessThanOrEqual(280);
  });
});

describe('parsePullRequest', () => {
  it('accepts null bodies and rejects malformed json', () => {
    expect(pr({ body: null }).body).toBe('');
    expect(() => parsePullRequest({ number: 'one' })).toThrow(ShiplogError);
  });
});

describe('pull requests without the template', () => {
  it('keeps free-form sections as what changed, minus process sections and footers', () => {
    const body = [
      '## Welcome card',
      '- Shown on a first visit.',
      '',
      '## Degree filter',
      'A switch beside the list.',
      '',
      '## Tests',
      '- unit',
      '',
      '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
      'Co-Authored-By: Someone <x@example.com>',
    ].join('\n');
    const conversion = pullRequestToEntry(
      pr({ title: 'Explorer: a welcome card', body }),
      config(),
    );
    if (conversion.kind !== 'entry') {
      throw new Error('expected entry');
    }
    const { entry } = conversion;
    expect(entry.body).toBe(
      '## What changed\n\n### Welcome card\n\n- Shown on a first visit.\n\n### Degree filter\n\nA switch beside the list.',
    );
    expect(entry.data.summary).toBe('Shown on a first visit.');
    expect(entry.warnings.some((warning) => warning.includes('Behavior change'))).toBe(true);
  });
});

describe('fallback type inference', () => {
  it('reads a leading verb, ignoring an area prefix', () => {
    const typeOf = (title: string) =>
      entryOf(pullRequestToEntry(pr({ title }), config())).data.type;
    expect(typeOf('Fix the login redirect')).toBe('fix');
    expect(parseDirectives('- [x] Bug fix').type).toBe('fix');
    expect(parseDirectives('- [x] Fix').type).toBe('fix');
    expect(parseDirectives('type: bugfix').type).toBe('fix');
    expect(typeOf('Explorer: add zoom buttons')).toBe('feature');
    expect(typeOf('Speed up the nightly export')).toBe('improvement');
    expect(typeOf('Show one city at a time')).toBe('improvement');
    expect(typeOf('Addressing feedback')).toBe('improvement');
  });

  it('tags pull requests that only touch docs, tests or CI as internal improvements', () => {
    const dataOf = (files: Array<{ path: string }>) =>
      entryOf(
        pullRequestToEntry(
          pr({
            title: 'Add a worked example',
            files: files.map((file) => ({ ...file, additions: 1, deletions: 0 })),
          }),
          config(),
        ),
      ).data;
    const docs = dataOf([{ path: 'docs/guide.md' }, { path: 'tests/test_graph.py' }]);
    expect(docs.type).toBe('improvement');
    expect(docs.tags).toContain('internal');
    expect(
      dataOf([{ path: 'explorer/e2e/map.spec.ts' }, { path: '.github/workflows/ci.yml' }]).tags,
    ).toContain('internal');
    const product = dataOf([{ path: 'docs/guide.md' }, { path: 'src/app.ts' }]);
    expect(product.type).toBe('feature');
    expect(product.tags).not.toContain('internal');
  });

  it('tags chore-style prefixes as internal and lets the speed-up verb add a performance tag', () => {
    const chore = entryOf(pullRequestToEntry(pr({ title: 'chore: add a lint rule' }), config()));
    expect(chore.data.type).toBe('improvement');
    expect(chore.data.tags).toContain('internal');
    expect(chore.warnings.some((warning) => warning.includes('No change type'))).toBe(false);
    const speed = entryOf(pullRequestToEntry(pr({ title: 'Speed up the export' }), config()));
    expect(speed.data.tags).toContain('performance');
  });
});
