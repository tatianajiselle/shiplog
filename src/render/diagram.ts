import { html, type SafeHtml } from './html.js';

export function diagramSource(source: string, label: string): SafeHtml {
  return html`<div class="diagram-frame">
    <pre class="diagram" role="img" aria-label="${label}">${source}</pre>
  </div>`;
}
