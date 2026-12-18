const ABSOLUTE = /^(https?:)?\/\//i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const UNSAFE = /^\s*(javascript|vbscript|data|file):/i;

export function resolveAsset(src: string, base: string): string {
  const trimmed = src.trim();
  if (UNSAFE.test(trimmed)) {
    return '#';
  }
  if (ABSOLUTE.test(trimmed)) {
    return trimmed;
  }
  if (SCHEME.test(trimmed) || trimmed.startsWith('#')) {
    return trimmed;
  }
  return `${base}${trimmed.replace(/^(\.\/)+/, '').replace(/^\/+/, '')}`;
}

export function joinUrl(url: string, path: string): string {
  return `${url.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}
