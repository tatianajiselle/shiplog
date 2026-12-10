const DAY = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });

const NUMBER = new Intl.NumberFormat('en-US');

function toDate(isoDay: string): Date {
  return new Date(`${isoDay}T00:00:00Z`);
}

export function formatDay(isoDay: string): string {
  return DAY.format(toDate(isoDay));
}

export function formatWeekday(isoDay: string): string {
  return WEEKDAY.format(toDate(isoDay));
}

export function formatNumber(value: number): string {
  return NUMBER.format(value);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

export function isoTimestamp(isoDay: string): string {
  return `${isoDay}T00:00:00Z`;
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}
