import MarkdownIt from 'markdown-it';
import { resolveAsset } from './assets.js';
import { diagramSource } from './diagram.js';
import { raw } from './html.js';
import type { SafeHtml } from './html.js';

function createRenderer(base: string) {
  const md = new MarkdownIt({ html: false, linkify: true, typographer: true });

  const defaultImage = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token) {
      const src = token.attrGet('src');
      if (src !== null) {
        token.attrSet('src', resolveAsset(String(src), base));
      }
      token.attrSet('loading', 'lazy');
      token.attrSet('decoding', 'async');
    }
    return defaultImage
      ? defaultImage(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options);
  };

  const defaultLink =
    md.renderer.rules.link_open ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const attr = token?.attrGet('href');
    const href = attr === null || attr === undefined ? '' : String(attr);
    if (token && href) {
      if (/^https?:\/\//i.test(href)) {
        token.attrSet('rel', 'noopener noreferrer');
      } else if (!href.startsWith('#') && !/^mailto:/i.test(href)) {
        token.attrSet('href', resolveAsset(href, base));
      }
    }
    return defaultLink(tokens, idx, options, env, self);
  };

  const defaultTable =
    md.renderer.rules.table_open ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.table_open = (tokens, idx, options, env, self) =>
    `<div class="table-scroll">${defaultTable(tokens, idx, options, env, self)}`;
  md.renderer.rules.table_close = () => '</table></div>\n';

  const defaultFence =
    md.renderer.rules.fence ??
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token?.info.trim().split(/\s+/)[0]?.toLowerCase() === 'mermaid') {
      return `${diagramSource(token.content.trim(), 'Diagram').value}\n`;
    }
    return defaultFence(tokens, idx, options, env, self);
  };

  return md;
}

const cache = new Map<string, ReturnType<typeof createRenderer>>();

export function renderMarkdown(source: string, base: string): SafeHtml {
  let md = cache.get(base);
  if (!md) {
    md = createRenderer(base);
    cache.set(base, md);
  }
  return raw(md.render(source));
}
