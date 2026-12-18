const SAFE: unique symbol = Symbol('shiplog.safe-html');

export interface SafeHtml {
  readonly [SAFE]: true;
  readonly value: string;
}

export type HtmlValue =
  SafeHtml | string | number | boolean | null | undefined | ReadonlyArray<HtmlValue>;

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

export function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"'`]/g, (char) => ESCAPES[char] ?? char);
}

export function raw(value: string): SafeHtml {
  return { [SAFE]: true, value };
}

export function isSafeHtml(value: unknown): value is SafeHtml {
  return typeof value === 'object' && value !== null && SAFE in value;
}

function serialize(value: HtmlValue): string {
  if (value === null || value === undefined || value === false || value === true) {
    return '';
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'string') {
    return escapeHtml(value);
  }
  if (isSafeHtml(value)) {
    return value.value;
  }
  return value.map(serialize).join('');
}

export function html(strings: TemplateStringsArray, ...values: Array<HtmlValue>): SafeHtml {
  let out = strings[0] ?? '';
  for (let i = 0; i < values.length; i++) {
    out += serialize(values[i]) + (strings[i + 1] ?? '');
  }
  return raw(out);
}

export function join(parts: ReadonlyArray<HtmlValue>, separator: HtmlValue = ''): SafeHtml {
  const rendered = parts.flatMap((part) => {
    const text = serialize(part);
    return text.length > 0 ? [text] : [];
  });
  return raw(rendered.join(serialize(separator)));
}

export function attrs(map: Record<string, string | number | boolean | null | undefined>): SafeHtml {
  const out: Array<string> = [];
  for (const [name, value] of Object.entries(map)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    out.push(value === true ? name : `${name}="${escapeHtml(String(value))}"`);
  }
  return raw(out.length > 0 ? ` ${out.join(' ')}` : '');
}
