import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config.js';
import { activityChart, weeklyActivity } from '../src/render/activity.js';
import { renderSite } from '../src/render/site.js';
import { frontmatterSchema } from '../src/schema.js';
import type { Entry, FrontmatterInput } from '../src/schema.js';

function entry(slug: string, data: Partial<FrontmatterInput> = {}): Entry {
  return {
    slug,
    file: `${slug}.md`,
    body: '',
    data: frontmatterSchema.parse({
      title: 'A change',
      date: '2026-12-02',
      type: 'feature',
      summary: 'Why it matters.',
      ...data,
    }),
  };
}

function render(entries: Array<Entry>) {
  const files = renderSite({
    entries,
    config: parseConfig({
      title: 'Test log',
      areas: [
        { name: 'Web app', match: ['web/**'], audience: ['users'] },
        { name: 'API', match: ['api/**'], audience: ['developers'] },
      ],
    }),
    base: '/',
    version: 'abc123',
    generator: 'shiplog test',
  });
  return (path: string) => {
    const file = files.find((candidate) => candidate.path === path);
    if (!file) {
      throw new Error(`missing ${path}`);
    }
    return file.content;
  };
}

const area = (name: string, additions = 10) => ({ area: name, files: 1, additions, deletions: 0 });

const entries = [
  entry('2026-12-02-a', {
    type: 'fix',
    tags: ['quiet'],
    footprint: [area('Web app'), area('API')],
  }),
  entry('2026-11-20-b', { date: '2026-11-20', footprint: [area('Web app')] }),
  entry('2026-09-01-c', { date: '2026-09-01', type: 'security', footprint: [area('API')] }),
];

describe('weeklyActivity', () => {
  it('buckets changes into weeks ending on the given day, oldest first', () => {
    const weeks = weeklyActivity(entries, '2026-12-02', 4);
    expect(weeks.map((week) => week.count)).toEqual([0, 0, 1, 1]);
    expect(weeks.at(-1)?.start).toBe('2026-11-26');
    expect(weeks[0]?.start).toBe('2026-11-05');
  });

  it('draws one mark per week with a readable label and a tooltip per week', () => {
    const chart = activityChart(weeklyActivity(entries, '2026-12-02', 4), {
      color: '#123456',
    }).value;
    expect(chart).toContain(
      'aria-label="2 changes in the last 4 weeks. Per week, oldest first: 0, 0, 1, 1"',
    );
    expect(chart.match(/class="activity-bar"/g)).toHaveLength(2);
    expect(chart.match(/class="activity-empty"/g)).toHaveLength(2);
    expect(chart).toContain('<title>Week of Nov 26, 2026: 1 change</title>');
    expect(chart).toContain('--c:#123456');
  });
});

describe('timeline layout', () => {
  const get = render(entries);
  const index = get('index.html');

  it('puts search and checkbox-style filters in a sidebar beside the feed', () => {
    expect(index).toMatch(
      /<div class="wrap feed-layout">\s*<aside class="sidebar">\s*<div class="sidebar-intro">\s*<p class="sticker" aria-hidden="true">[\s\S]*?<\/p>\s*<h1 class="display" style="--fit-chars: 4">Test log<\/h1>/,
    );
    expect(index).toContain(
      '<div class="sidebar-tools" role="search" aria-label="Filter changes">',
    );
    expect(index).toMatch(
      /<div class="timeline">[\s\S]*<section class="day" data-day="2026-12-02">/,
    );
    expect(index).toContain('<details class="filter-panel" open data-filter-panel>');
    expect(index).toMatch(/<p class="facet-label" id="facet-type">Type<\/p>/);
    expect(index).toMatch(/<p class="facet-label" id="facet-area">Subsystem<\/p>/);
    expect(index).toMatch(/<p class="facet-label" id="facet-audience">Audience<\/p>/);
    expect(index).toMatch(/class="facet-option"[^>]*data-filter="type"[^>]*data-value="fix"/s);
    expect(index).not.toContain('class="toolbar"');
    expect(index).toMatch(/data-value="fix"[^>]*>[\s\S]*?Bug fix/);
    expect(index).toMatch(
      /data-value="breaking"\s+data-type="breaking"\s+aria-pressed="false"\s+disabled/,
    );
  });

  it('hides extra subsystems behind a show more button once there are more than eight', () => {
    const many = Array.from({ length: 11 }, (_, n) =>
      entry(`2026-12-0${String((n % 9) + 1)}-x${String(n)}`, {
        date: `2026-12-0${String((n % 9) + 1)}`,
        footprint: [area(`Area ${String(n)}`, 20 - n)],
      }),
    );
    const page = render(many)('index.html');
    expect(page.match(/class="facet-extra"/g)).toHaveLength(3);
    expect(page).toMatch(/data-facet-more aria-expanded="false">\s*Show 3 more/);
  });

  it('keeps feed cards to one footprint line and leaves tags for the entry page', () => {
    expect(index).toContain('class="entry-foot"');
    expect(index).toContain('class="entry-stripe"');
    expect(index).not.toContain('#quiet');
    expect(index).not.toContain('<li class="tag">quiet</li>');
    expect(get('entries/2026-12-02-a/index.html')).toContain('<li class="tag">quiet</li>');
  });

  it('ships a hidden new-since-last-visit banner for the script to fill', () => {
    expect(index).toMatch(/<p class="since-visit" data-since hidden>/);
    expect(index).toContain('data-only-new aria-pressed="false"');
  });
});

describe('subsystem cards and entry pages', () => {
  const get = render(entries);

  it('shows twelve weeks of activity on each card and the group page', () => {
    const overview = get('areas/index.html');
    expect(overview.match(/class="activity activity-small"/g)).toHaveLength(2);
    expect(overview).toContain('All 2 changes');
    expect(overview).not.toMatch(/>\s*Open\s*</);
    expect(get('areas/api/index.html')).toContain('class="activity activity-large"');
    expect(get('audiences/index.html')).toMatch(/class="group-activity"\s+data-audience="users"/);
  });

  it('offers copy as markdown, hidden until the script can use the clipboard', () => {
    expect(get('entries/2026-12-02-a/index.html')).toMatch(
      /data-copy-markdown="\/entries\/2026-12-02-a\.md"\s+hidden/,
    );
  });
});

describe('site chrome', () => {
  const get = render(entries);

  it('shows view links in the header and marks the current one', () => {
    const areas = get('areas/index.html');
    expect(areas).toContain('<nav class="site-nav" aria-label="Views">');
    expect(areas).toMatch(/<a\s+href="\/areas\/"\s+aria-current="page"\s*>Subsystems<\/a/);
    expect(get('index.html')).toMatch(/<a\s+href="\/"\s+aria-current="page"\s*>Timeline<\/a/);
  });

  it('labels the sticker with the count and the first ship month', () => {
    expect(get('index.html')).toMatch(
      /<span class="sticker-count">3 shipped<\/span>\s*<span class="sticker-note">since Sep 2026<\/span>/,
    );
    expect(get('areas/api/index.html')).toContain('in API · since Sep 2026');
  });

  it('preloads the display font and keeps the footer mark out of the accessibility tree', () => {
    const index = get('index.html');
    expect(index).toMatch(/rel="preload"\s+href="\/assets\/fonts\/display\.woff2"\s+as="font"/);
    expect(index).toContain('<p class="footer-mark wrap" aria-hidden="true">Test log</p>');
  });
});

describe('date range filter', () => {
  const get = render(entries);

  it('bounds the date inputs to the first and last ship day', () => {
    const index = get('index.html');
    expect(index).toContain('<p class="facet-label" id="facet-date">Date</p>');
    expect(index).toMatch(/name="from"\s+min="2026-09-01"\s+max="2026-12-02"\s+data-date-from/);
    expect(index).toMatch(/name="to"\s+min="2026-09-01"\s+max="2026-12-02"\s+data-date-to/);
    expect(index.match(/data-date-preset="\d+"/g)).toEqual([
      'data-date-preset="7"',
      'data-date-preset="30"',
      'data-date-preset="90"',
    ]);
  });

  it('omits the date group when every change shipped on one day', () => {
    const single = render([entry('2026-12-02-a', { footprint: [area('Web app')] })]);
    expect(single('index.html')).not.toContain('data-date-range');
  });
});
