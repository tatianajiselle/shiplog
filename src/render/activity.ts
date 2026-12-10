import type { Entry } from '../schema.js';
import { formatDay, plural } from './format.js';
import { html } from './html.js';
import type { SafeHtml } from './html.js';

export const ACTIVITY_WEEKS = 12;

const DAY_MS = 86_400_000;

function dayNumber(isoDay: string): number {
  return Math.floor(Date.parse(`${isoDay}T00:00:00Z`) / DAY_MS);
}

function isoFromDayNumber(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export interface WeekBucket {
  readonly start: string;
  readonly count: number;
}

export function weeklyActivity(
  entries: ReadonlyArray<Entry>,
  end: string,
  weeks = ACTIVITY_WEEKS,
): Array<WeekBucket> {
  const last = dayNumber(end);
  const counts = new Array<number>(weeks).fill(0);
  for (const entry of entries) {
    const back = Math.floor((last - dayNumber(entry.data.date)) / 7);
    if (back >= 0 && back < weeks) {
      counts[weeks - 1 - back] = (counts[weeks - 1 - back] ?? 0) + 1;
    }
  }
  return counts.map((count, index) => ({
    start: isoFromDayNumber(last - (weeks - 1 - index) * 7 - 6),
    count,
  }));
}

export function activityChart(
  buckets: ReadonlyArray<WeekBucket>,
  options: { color?: string; size?: 'small' | 'large' } = {},
): SafeHtml {
  const size = options.size ?? 'small';
  const height = size === 'large' ? 44 : 26;
  const gap = 2;
  const bar = size === 'large' ? 14 : 8;
  const width = buckets.length * (bar + gap) - gap;
  const max = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const label = `${plural(total, 'change')} in the last ${String(buckets.length)} weeks. Per week, oldest first: ${buckets.map((bucket) => String(bucket.count)).join(', ')}`;
  return html`<figure
    class="activity activity-${size}"
    ${options.color ? html`style="--c:${options.color}"` : ''}
  >
    <svg
      class="activity-chart"
      viewBox="0 0 ${width} ${height}"
      width="${width}"
      height="${height}"
      role="img"
      aria-label="${label}"
    >
      ${buckets.map((bucket, index) => {
        const x = index * (bar + gap);
        const tip = `Week of ${formatDay(bucket.start)}: ${plural(bucket.count, 'change')}`;
        if (bucket.count === 0) {
          return html`<rect
            class="activity-empty"
            x="${x}"
            y="${height - 2}"
            width="${bar}"
            height="2"
            rx="1"
            ><title>${tip}</title></rect
          >`;
        }
        const h = Math.max(4, Math.round((bucket.count / max) * height));
        const y = height - h;
        const r = 2;
        const d = `M${String(x)} ${String(height)}V${String(y + r)}Q${String(x)} ${String(y)} ${String(x + r)} ${String(y)}H${String(x + bar - r)}Q${String(x + bar)} ${String(y)} ${String(x + bar)} ${String(y + r)}V${String(height)}Z`;
        return html`<path class="activity-bar" d="${d}"><title>${tip}</title></path>`;
      })}
    </svg>
    <figcaption class="activity-caption">${String(buckets.length)} weeks</figcaption>
  </figure>`;
}
