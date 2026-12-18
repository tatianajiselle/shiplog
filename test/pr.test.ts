import { describe, expect, it } from 'vitest';
import {
  computeFootprint,
  OTHER_AREA,
  parsePullRequest,
  parseTitle,
  pullRequestToEntry,
  TITLE_ONLY_WARNING,
  typeFromLabels,
} from '../src/pr.js';
import type { Conversion } from '../src/pr.js';
import { ShiplogError } from '../src/errors.js';
import { parseWrittenEntry } from '../src/source.js';
import type { EntrySource } from '../src/source.js';
import { config, pr } from './helpers.js';

function file(text: string): EntrySource {
  return { kind: 'file', path: '.shiplog/x.md', entry: parseWrittenEntry(text, '.shiplog/x.md') };
}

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
  const entryFile = [
    '---',
    'title: Search results appear while you type.',
    'summary: Before, you pressed Enter and waited. Now results update after each keystroke.',
    'type: improvement',
    'stage: beta',
    'audience: users, developers',
    'tags: [search]',
    '---',
    '',
    '## What changed',
    '',
    '- The input runs the query after each keystroke.',
    '',
    '## Visuals',
    '',
    '| Before | After |',
    '| --- | --- |',
    '| ![Old](/media/old.png) | ![New](/media/new.png) |',
  ].join('\n');

  it('builds the entry from a .shiplog file and adds the pull request details', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({
          files: [
            { path: 'src/search/input.ts', additions: 12, deletions: 9 },
            { path: '.shiplog/instant-search.md', additions: 15, deletions: 0 },
          ],
        }),
        config({ areas: [{ name: 'Search', match: ['src/search/**'] }] }),
        { source: file(entryFile) },
      ),
    );
    expect(entry.filename).toBe('2026-12-02-pr-42-search-results-appear-while-you-type.md');
    expect(entry.warnings).toEqual([]);
    expect(entry.data).toMatchObject({
      title: 'Search results appear while you type',
      summary: 'Before, you pressed Enter and waited. Now results update after each keystroke.',
      type: 'improvement',
      stage: 'beta',
      audience: ['users', 'developers'],
      tags: ['search'],
      authors: ['juno-hale'],
      commit: '9f8e7d6c5b4a',
      pr: { number: 42, title: 'Instant results while typing' },
      footprint: [{ area: 'Search', files: 1, additions: 12, deletions: 9 }],
      visuals: [{ before: '/media/old.png', after: '/media/new.png', alt: 'New' }],
    });
    expect(entry.body).toBe('## What changed\n\n- The input runs the query after each keystroke.');
  });

  it('uses the pull request title when there is no file or draft', () => {
    const entry = entryOf(pullRequestToEntry(pr(), config()));
    expect(entry.data.title).toBe('Instant results while typing');
    expect(entry.data.summary).toBe('Instant results while typing');
    expect(entry.data.type).toBe('feature');
    expect(entry.body).toBe('');
    expect(entry.warnings).toEqual([TITLE_ONLY_WARNING]);
  });

  it('warns when the type is unknown', () => {
    const entry = entryOf(pullRequestToEntry(pr({ title: 'Update things' }), config()));
    expect(entry.data.type).toBe('improvement');
    expect(entry.warnings).toHaveLength(2);
  });

  it('applies type precedence: header > breaking marker > labels > prefix', () => {
    const labels = [{ name: 'bug' }];
    const convert = (title: string, source?: EntrySource) =>
      entryOf(pullRequestToEntry(pr({ title, labels }), config(), source ? { source } : {})).data
        .type;
    expect(convert('feat!: drop v1', file('---\ntitle: A\nsummary: B\ntype: security\n---'))).toBe(
      'security',
    );
    expect(convert('feat!: drop v1')).toBe('breaking');
    expect(convert('feat: add v2')).toBe('fix');
    const perf = entryOf(pullRequestToEntry(pr({ title: 'perf: faster' }), config())).data;
    expect(perf.type).toBe('improvement');
    expect(perf.tags).toContain('performance');
  });

  it('adds mapped labels to the tags in the header', () => {
    const entry = entryOf(
      pullRequestToEntry(
        pr({
          title: 'feat: bulk export',
          labels: [{ name: 'dependencies' }, { name: 'performance' }],
        }),
        config(),
        { source: file('---\ntitle: A\nsummary: B\ntags: export\n---') },
      ),
    );
    expect(entry.data.tags).toEqual(['export', 'internal', 'performance']);
  });

  it('skips by label, header and bot author', () => {
    expect(pullRequestToEntry(pr({ labels: [{ name: 'Skip-Changelog' }] }), config())).toEqual({
      kind: 'skip',
      reason: 'labelled "Skip-Changelog"',
    });
    expect(pullRequestToEntry(pr(), config(), { source: file('---\nskip: true\n---') })).toEqual({
      kind: 'skip',
      reason: 'the entry says skip',
    });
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

  it('truncates long pull request titles to schema limits', () => {
    const entry = entryOf(pullRequestToEntry(pr({ title: 'x '.repeat(200) }), config()));
    expect(entry.data.title.length).toBeLessThanOrEqual(160);
  });
});

describe('parsePullRequest', () => {
  it('ignores the description and rejects malformed json', () => {
    expect('body' in pr({ body: 'Not read.' })).toBe(false);
    expect(() => parsePullRequest({ number: 'one' })).toThrow(ShiplogError);
  });
});

describe('fallback type inference', () => {
  it('reads a leading verb, ignoring an area prefix', () => {
    const typeOf = (title: string) =>
      entryOf(pullRequestToEntry(pr({ title }), config())).data.type;
    expect(typeOf('Fix the login redirect')).toBe('fix');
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
