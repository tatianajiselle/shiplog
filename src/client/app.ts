export {};

const THEME_KEY = 'shiplog-theme';
const root = document.documentElement;
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

type Theme = 'light' | 'dark';

function effectiveTheme(): Theme {
  const chosen = root.getAttribute('data-theme');
  if (chosen === 'light' || chosen === 'dark') {
    return chosen;
  }
  return darkQuery.matches ? 'dark' : 'light';
}

function persistTheme(theme: Theme): boolean {
  try {
    localStorage.setItem(THEME_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

function initTheme(): void {
  const button = document.querySelector<HTMLButtonElement>('.theme-toggle');
  if (!button) {
    return;
  }
  const sync = (): void => {
    const next: Theme = effectiveTheme() === 'dark' ? 'light' : 'dark';
    button.setAttribute('aria-label', `Switch to ${next} theme`);
    button.title = `Switch to ${next} theme`;
  };
  button.addEventListener('click', () => {
    const next: Theme = effectiveTheme() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    persistTheme(next);
    sync();
  });
  darkQuery.addEventListener('change', sync);
  sync();
}

function initCompare(): void {
  for (const range of document.querySelectorAll<HTMLInputElement>('.compare-range')) {
    const figure = range.closest<HTMLElement>('.visual-compare');
    if (!figure) {
      continue;
    }
    const update = (): void => {
      figure.style.setProperty('--pos', `${range.value}%`);
      range.setAttribute('aria-valuetext', `${range.value}% before`);
    };
    range.addEventListener('input', update);
    update();
  }
}

const SEEN_KEY = 'shiplog-seen';

interface Seen {
  readonly date: string;
  readonly ids: ReadonlyArray<string>;
}

interface Dated {
  readonly id: string;
  readonly date: string;
}

function readSeen(value: string | null): Seen | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) {
      return undefined;
    }
    const { date, ids } = parsed as { date?: unknown; ids?: unknown };
    if (typeof date !== 'string' || !Array.isArray(ids)) {
      return undefined;
    }
    return { date, ids: ids.filter((id): id is string => typeof id === 'string') };
  } catch {
    return undefined;
  }
}

function newSinceLastVisit(items: ReadonlyArray<Dated>): Set<string> {
  const brand = document.querySelector('.brand')?.getAttribute('href') ?? '/';
  const key = `${SEEN_KEY}:${brand}`;
  let baseline: Seen | undefined;
  try {
    const session = sessionStorage.getItem(key);
    if (session === null) {
      baseline = readSeen(localStorage.getItem(key));
      sessionStorage.setItem(key, JSON.stringify(baseline ?? null));
    } else {
      baseline = readSeen(session);
    }
    const newest = items[0]?.date;
    if (newest && document.body.classList.contains('page-index')) {
      const ids = items.filter((item) => item.date === newest).map((item) => item.id);
      localStorage.setItem(key, JSON.stringify({ date: newest, ids }));
    }
  } catch {
    return new Set();
  }
  if (!baseline) {
    return new Set();
  }
  const { date, ids } = baseline;
  return new Set(
    items
      .filter((item) => item.date > date || (item.date === date && !ids.includes(item.id)))
      .map((item) => item.id),
  );
}

function initFilterPanel(): void {
  const panel = document.querySelector<HTMLDetailsElement>('[data-filter-panel]');
  if (!panel) {
    return;
  }
  const narrow = window.matchMedia('(max-width: 960px)');
  const sync = (): void => {
    panel.open = !narrow.matches;
  };
  panel.querySelector('summary')?.addEventListener('click', (event) => {
    if (!narrow.matches) {
      event.preventDefault();
    }
  });
  narrow.addEventListener('change', sync);
  sync();

  for (const button of panel.querySelectorAll<HTMLButtonElement>('[data-facet-more]')) {
    const group = button.closest<HTMLElement>('[data-facet]');
    if (!group) {
      continue;
    }
    const label = button.textContent.trim();
    const toggle = (expanded: boolean): void => {
      group.toggleAttribute('data-expanded', expanded);
      button.setAttribute('aria-expanded', String(expanded));
      button.textContent = expanded ? 'Show fewer' : label;
    };
    button.addEventListener('click', () => {
      toggle(!group.hasAttribute('data-expanded'));
    });
    if (group.querySelector('.facet-extra [aria-pressed="true"]')) {
      toggle(true);
    }
  }
}

function initCopyMarkdown(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy-markdown]')) {
    const source = button.dataset.copyMarkdown;
    if (!source || typeof navigator.clipboard === 'undefined') {
      continue;
    }
    const label = button.textContent.trim();
    let text: Promise<string> | undefined;
    const load = (): Promise<string> => {
      text ??= fetch(source).then((response) => {
        if (!response.ok) {
          throw new Error(String(response.status));
        }
        return response.text();
      });
      return text;
    };
    button.hidden = false;
    button.setAttribute('aria-live', 'polite');
    button.addEventListener('pointerenter', () => void load().catch(() => undefined), {
      once: true,
    });
    button.addEventListener('focus', () => void load().catch(() => undefined), { once: true });
    let timer: number | undefined;
    button.addEventListener('click', () => {
      void load()
        .then((markdown) => navigator.clipboard.writeText(markdown))
        .then(
          () => 'Copied',
          () => {
            text = undefined;
            return 'Copy failed';
          },
        )
        .then((result) => {
          button.textContent = result;
          window.clearTimeout(timer);
          timer = window.setTimeout(() => {
            button.textContent = label;
          }, 1800);
        });
    });
  }
}

interface FeedItem {
  readonly el: HTMLElement;
  readonly type: string;
  readonly areas: ReadonlyArray<string>;
  readonly audiences: ReadonlyArray<string>;
  readonly search: string;
  readonly date: string;
  readonly fresh: boolean;
}

interface FilterState {
  types: Set<string>;
  areas: Set<string>;
  audiences: Set<string>;
  query: string;
  from: string;
  to: string;
  onlyNew: boolean;
  limit: number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function readDate(params: URLSearchParams, key: string): string {
  const value = params.get(key) ?? '';
  return ISO_DATE.test(value) ? value : '';
}

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - (days - 1));
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseAreas(value: string | undefined): Array<string> {
  if (!value) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function readList(params: URLSearchParams, key: string): Set<string> {
  const values = params
    .getAll(key)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);
  return new Set(values);
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function initFeed(): void {
  const feed = document.querySelector<HTMLElement>('[data-feed]');
  if (!feed) {
    return;
  }

  const entries = Array.from(feed.querySelectorAll<HTMLElement>('.entry'));
  const dated = entries.map((el) => ({
    id: el.id,
    date: el.closest<HTMLElement>('.day')?.dataset.day ?? '',
  }));
  const fresh = newSinceLastVisit(dated);
  const items: Array<FeedItem> = entries.map((el, index) => ({
    el,
    date: dated[index]?.date ?? '',
    type: el.dataset.type ?? '',
    areas: parseAreas(el.dataset.areas),
    audiences: parseAreas(el.dataset.audiences),
    search: el.dataset.search ?? '',
    fresh: fresh.has(el.id),
  }));
  for (const item of items) {
    if (!item.fresh) {
      continue;
    }
    const badge = document.createElement('span');
    badge.className = 'badge badge-new';
    badge.textContent = 'New';
    item.el.querySelector('.badges')?.append(badge);
  }
  const days = Array.from(feed.querySelectorAll<HTMLElement>('.day'));
  const chips = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-filter]'));
  const search = document.querySelector<HTMLInputElement>('[data-search-input]');
  const more = document.querySelector<HTMLButtonElement>('[data-show-more]');
  const empty = document.querySelector<HTMLElement>('[data-feed-empty]');
  const count = document.querySelector<HTMLElement>('[data-result-count]');
  const clears = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-clear-filters]'));
  const active = document.querySelector<HTMLElement>('[data-filter-active]');
  const since = document.querySelector<HTMLElement>('[data-since]');
  const sinceText = document.querySelector<HTMLElement>('[data-since-text]');
  const onlyNew = document.querySelector<HTMLButtonElement>('[data-only-new]');
  const fromInput = document.querySelector<HTMLInputElement>('[data-date-from]');
  const toInput = document.querySelector<HTMLInputElement>('[data-date-to]');
  const presets = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-date-preset]'));
  const freshCount = items.filter((item) => item.fresh).length;
  if (since && sinceText && freshCount > 0) {
    since.hidden = false;
    sinceText.textContent = `${String(freshCount)} new since your last visit`;
  }
  const pageSize = Math.max(1, Number(feed.dataset.pageSize) || 25);

  const params = new URLSearchParams(window.location.search);
  const state: FilterState = {
    types: readList(params, 'type'),
    areas: readList(params, 'area'),
    audiences: readList(params, 'audience'),
    query: (params.get('q') ?? '').trim(),
    from: readDate(params, 'from'),
    to: readDate(params, 'to'),
    onlyNew: false,
    limit: pageSize,
  };

  if (state.from && state.to && state.from > state.to) {
    [state.from, state.to] = [state.to, state.from];
  }

  const setFor = (filter: string | undefined): Set<string> =>
    filter === 'area' ? state.areas : filter === 'audience' ? state.audiences : state.types;

  const hasFilters = (): boolean =>
    state.types.size > 0 ||
    state.areas.size > 0 ||
    state.audiences.size > 0 ||
    state.query.length > 0 ||
    state.from.length > 0 ||
    state.to.length > 0 ||
    state.onlyNew;

  const hashTarget = window.location.hash
    ? items.findIndex((item) => `#${item.el.id}` === decodeURIComponent(window.location.hash))
    : -1;
  if (hashTarget >= 0 && !hasFilters()) {
    state.limit = Math.ceil((hashTarget + 1) / pageSize) * pageSize;
  }

  if (search) {
    search.value = state.query;
  }

  const syncDates = (): void => {
    if (fromInput) {
      fromInput.value = state.from;
      fromInput.max = state.to || (toInput?.getAttribute('max') ?? '');
    }
    if (toInput) {
      toInput.value = state.to;
      toInput.min = state.from || (fromInput?.getAttribute('min') ?? '');
    }
    for (const preset of presets) {
      const start = daysAgo(Number(preset.dataset.datePreset));
      preset.setAttribute('aria-pressed', String(state.from === start && state.to === ''));
    }
  };

  const matches = (item: FeedItem, tokens: ReadonlyArray<string>): boolean =>
    (state.types.size === 0 || state.types.has(item.type)) &&
    (state.areas.size === 0 || item.areas.some((area) => state.areas.has(area))) &&
    (state.audiences.size === 0 ||
      item.audiences.some((audience) => state.audiences.has(audience))) &&
    (!state.onlyNew || item.fresh) &&
    (state.from === '' || item.date >= state.from) &&
    (state.to === '' || item.date <= state.to) &&
    tokens.every((token) => item.search.includes(token));

  let matched: Array<FeedItem> = [];

  const apply = (): void => {
    const tokens = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    matched = items.filter((item) => matches(item, tokens));
    const visible = new Set(matched.slice(0, state.limit));

    for (const item of items) {
      item.el.hidden = !visible.has(item);
    }
    for (const day of days) {
      day.hidden = day.querySelector('.entry:not([hidden])') === null;
    }

    const remaining = matched.length - visible.size;
    if (more) {
      more.hidden = remaining <= 0;
      more.textContent = `Show more (${String(remaining)})`;
    }
    if (empty) {
      empty.hidden = matched.length > 0;
    }
    if (count) {
      const noun = items.length === 1 ? 'change' : 'changes';
      count.textContent = hasFilters()
        ? `${String(matched.length)} of ${String(items.length)} ${noun}`
        : `${String(items.length)} ${noun}`;
    }
    for (const chip of chips) {
      chip.setAttribute(
        'aria-pressed',
        String(setFor(chip.dataset.filter).has(chip.dataset.value ?? '')),
      );
    }
    const selected =
      state.types.size + state.areas.size + state.audiences.size + (state.from || state.to ? 1 : 0);
    if (active) {
      active.hidden = selected === 0;
      active.textContent = String(selected);
    }
    for (const button of clears) {
      if (button.closest('[data-filter-panel]')) {
        button.hidden = !hasFilters();
      }
    }
    onlyNew?.setAttribute('aria-pressed', String(state.onlyNew));
    syncDates();
  };

  const syncUrl = (): void => {
    const url = new URL(window.location.href);
    const setParam = (key: string, values: Iterable<string>): void => {
      const list = [...values];
      if (list.length > 0) {
        url.searchParams.set(key, list.join(','));
      } else {
        url.searchParams.delete(key);
      }
    };
    setParam('type', state.types);
    setParam('area', state.areas);
    setParam('audience', state.audiences);
    setParam('q', state.query ? [state.query] : []);
    setParam('from', state.from ? [state.from] : []);
    setParam('to', state.to ? [state.to] : []);
    url.hash = '';
    window.history.replaceState(null, '', url);
  };

  const update = (): void => {
    state.limit = pageSize;
    apply();
    syncUrl();
  };

  for (const chip of chips) {
    chip.addEventListener('click', () => {
      const value = chip.dataset.value ?? '';
      const set = setFor(chip.dataset.filter);
      if (set.has(value)) {
        set.delete(value);
      } else {
        set.add(value);
      }
      update();
    });
  }

  const onDate = (): void => {
    const from = fromInput && ISO_DATE.test(fromInput.value) ? fromInput.value : '';
    const to = toInput && ISO_DATE.test(toInput.value) ? toInput.value : '';
    [state.from, state.to] = from && to && from > to ? [to, from] : [from, to];
    update();
  };
  fromInput?.addEventListener('change', onDate);
  toInput?.addEventListener('change', onDate);

  for (const preset of presets) {
    preset.addEventListener('click', () => {
      const start = daysAgo(Number(preset.dataset.datePreset));
      const on = state.from === start && state.to === '';
      state.from = on ? '' : start;
      state.to = '';
      update();
    });
  }

  let timer: number | undefined;
  search?.addEventListener('input', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      state.query = search.value.trim();
      update();
    }, 120);
  });

  search?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && search.value) {
      event.preventDefault();
      search.value = '';
      state.query = '';
      update();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    if (isTyping(event.target) || !search) {
      return;
    }
    event.preventDefault();
    search.focus();
  });

  more?.addEventListener('click', () => {
    const firstHidden = matched[state.limit];
    state.limit += pageSize;
    apply();
    firstHidden?.el.querySelector<HTMLAnchorElement>('.entry-title a')?.focus({
      preventScroll: true,
    });
  });

  const clearAll = (): void => {
    state.types.clear();
    state.areas.clear();
    state.audiences.clear();
    state.query = '';
    state.from = '';
    state.to = '';
    state.onlyNew = false;
    if (search) {
      search.value = '';
    }
    update();
  };
  for (const button of clears) {
    button.addEventListener('click', clearAll);
  }

  onlyNew?.addEventListener('click', () => {
    state.onlyNew = !state.onlyNew;
    update();
  });

  apply();

  if (hashTarget >= 0 && !hasFilters()) {
    items[hashTarget]?.el.scrollIntoView({ block: 'start' });
  }
}

interface DiagramRenderer {
  initialize(config: Record<string, unknown>): void;
  run(options: { nodes: Array<HTMLElement>; suppressErrors?: boolean }): Promise<void>;
}

function isDiagramModule(value: unknown): value is { default: DiagramRenderer } {
  if (typeof value !== 'object' || value === null || !('default' in value)) {
    return false;
  }
  const renderer: unknown = value.default;
  return (
    typeof renderer === 'object' &&
    renderer !== null &&
    'initialize' in renderer &&
    'run' in renderer &&
    typeof renderer.initialize === 'function' &&
    typeof renderer.run === 'function'
  );
}

function diagramTheme(): Record<string, unknown> {
  const style = getComputedStyle(document.body);
  const token = (name: string): string => style.getPropertyValue(name).trim();
  const probe = (name: string): string => {
    const el = document.createElement('span');
    el.style.color = `var(${name})`;
    document.body.append(el);
    const value = getComputedStyle(el).color;
    el.remove();
    return value;
  };
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: token('--font-sans'),
    ...Object.fromEntries(
      ['flowchart', 'sequence', 'class', 'state', 'er', 'gantt', 'journey', 'requirement'].map(
        (kind) => [kind, { useMaxWidth: false }],
      ),
    ),
    themeVariables: {
      darkMode: effectiveTheme() === 'dark',
      background: probe('--surface'),
      primaryColor: probe('--surface-2'),
      primaryTextColor: probe('--fg'),
      primaryBorderColor: probe('--border-strong'),
      secondaryColor: probe('--surface-3'),
      tertiaryColor: probe('--surface'),
      lineColor: probe('--muted'),
      textColor: probe('--fg'),
      noteBkgColor: probe('--surface-3'),
      noteTextColor: probe('--fg-2'),
      edgeLabelBackground: probe('--surface'),
      clusterBkg: probe('--surface'),
      clusterBorder: probe('--border'),
      fontSize: '14px',
    },
  };
}

function fitDiagramPair(pair: HTMLElement): void {
  const sides = [...pair.querySelectorAll<HTMLElement>('pre.diagram')];
  const widths = sides.map((node) => node.querySelector('svg')?.viewBox.baseVal.width ?? 0);
  if (widths.some((width) => width === 0)) {
    return;
  }
  const chrome = sides.reduce(
    (sum, node) => {
      const style = getComputedStyle(node);
      return sum + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 2;
    },
    parseFloat(getComputedStyle(pair).columnGap) || 0,
  );
  const needed = widths.reduce((sum, width) => sum + width, chrome);
  pair.classList.toggle('diagram-pair-stacked', needed > pair.clientWidth);
}

async function initDiagrams(): Promise<void> {
  const nodes = [...document.querySelectorAll<HTMLElement>('pre.diagram')];
  const script = document
    .querySelector<HTMLMetaElement>('meta[name="shiplog-diagrams"]')
    ?.content.trim();
  const fallback = (list: ReadonlyArray<HTMLElement>): void => {
    for (const node of list) {
      node.classList.add('diagram-fallback');
    }
  };
  if (nodes.length === 0) {
    return;
  }
  if (!script) {
    fallback(nodes);
    return;
  }
  for (const node of nodes) {
    node.dataset.source = node.textContent;
  }

  let renderer: DiagramRenderer;
  try {
    const loaded: unknown = await import(script);
    if (!isDiagramModule(loaded)) {
      fallback(nodes);
      return;
    }
    renderer = loaded.default;
  } catch {
    fallback(nodes);
    return;
  }

  const drawn = new Set<HTMLElement>();
  let queued = Promise.resolve();
  const draw = (batch: Array<HTMLElement>): void => {
    if (batch.length === 0) {
      return;
    }
    queued = queued.then(async () => {
      renderer.initialize(diagramTheme());
      for (const node of batch) {
        node.removeAttribute('data-processed');
        node.textContent = node.dataset.source ?? '';
      }
      await renderer.run({ nodes: batch, suppressErrors: true });
      for (const node of batch) {
        const rendered = node.querySelector('svg') !== null;
        node.classList.toggle('diagram-rendered', rendered);
        node.classList.toggle('diagram-fallback', !rendered);
        if (!rendered) {
          node.textContent = node.dataset.source ?? '';
        }
      }
      for (const pair of new Set(batch.map((node) => node.closest<HTMLElement>('.diagram-pair')))) {
        if (pair) {
          fitDiagramPair(pair);
        }
      }
    });
  };

  const pairs = new ResizeObserver((records) => {
    for (const record of records) {
      if (record.target instanceof HTMLElement) {
        fitDiagramPair(record.target);
      }
    }
  });
  for (const pair of document.querySelectorAll<HTMLElement>('.diagram-pair')) {
    pairs.observe(pair);
  }

  const observer = new IntersectionObserver(
    (records) => {
      const batch = records.flatMap((record) =>
        record.isIntersecting && record.target instanceof HTMLElement ? [record.target] : [],
      );
      for (const node of batch) {
        observer.unobserve(node);
        drawn.add(node);
      }
      draw(batch);
    },
    { rootMargin: '600px 0px' },
  );
  for (const node of nodes) {
    observer.observe(node);
  }

  const redraw = (): void => {
    draw([...drawn]);
  };
  new MutationObserver(redraw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  darkQuery.addEventListener('change', () => {
    if (!root.hasAttribute('data-theme')) {
      redraw();
    }
  });
}

initTheme();
initCompare();
initFeed();
initFilterPanel();
initCopyMarkdown();
void initDiagrams();
