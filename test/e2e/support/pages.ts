/** Builders for the HTML pages the browser tests open. */

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export type AddOn = 'sync' | 'async' | 'defer' | 'none' | 'faulty' | 'failing' | 'baseline' | 'baseline030';

export interface PageSpec {
  /** Sources drawn in `<pre class="mermaid" id="d1">`, `d2`, … */
  diagrams: string[];
  /** How the add-on script is loaded after Mermaid. */
  addOn?: AddOn;
  /** Passed to `mermaid.initialize` right after Mermaid loads. */
  init?: Record<string, unknown>;
  /** HTML placed before the diagrams. */
  before?: string;
  /** A script run after the add-on. */
  script?: string;
  /** Loads the test helpers as `window.__T`. */
  harness?: boolean;
}

const ADD_ON: Record<AddOn, string> = {
  sync: '<script src="/dist/mermaid-stepper.min.js"></script>',
  async: '<script async src="/dist/mermaid-stepper.min.js"></script>',
  defer: '<script defer src="/dist/mermaid-stepper.min.js"></script>',
  faulty: '<script src="/test-dist/faulty/mermaid-stepper.min.js"></script>',
  /** Fails where `window.__msFail` says (see support/failing-on-demand.ts). */
  failing: '<script src="/test-dist/failing/mermaid-stepper.min.js"></script>',
  /** The script file of 0.2.0, as published (see support/baseline). */
  baseline: '<script src="/baseline/mermaid-stepper-0.2.0.min.js"></script>',
  /** The script file of 0.3.0, as published (see support/baseline). */
  baseline030: '<script src="/baseline/mermaid-stepper-0.3.0.min.js"></script>',
  none: '',
};

/** Records the library's events on the element around the diagrams, as `window.events`. */
const RECORD_EVENTS = `<script>
window.events = [];
for (const t of ['ready', 'step', 'error']) {
  document.getElementById('wrap').addEventListener('mermaid-stepper:' + t, (e) => {
    window.events.push({ type: t, id: e.target.id, detail: JSON.parse(JSON.stringify(e.detail)) });
  });
}
</script>`;

export function diagramsHtml(diagrams: string[]): string {
  return diagrams.map((d, i) => `<pre class="mermaid" id="d${i + 1}">${escapeHtml(d)}</pre>`).join('\n');
}

/** A page that loads Mermaid with a classic script tag. */
export function scriptPage(spec: PageSpec): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>test</title></head>
<body>
${spec.before ?? ''}
<div id="wrap">
${diagramsHtml(spec.diagrams)}
</div>
${RECORD_EVENTS}
<script src="/node_modules/mermaid/dist/mermaid.min.js"></script>
${spec.init ? `<script>mermaid.initialize(${JSON.stringify(spec.init)});</script>` : ''}
${ADD_ON[spec.addOn ?? 'sync']}
${spec.harness ? '<script src="/test-dist/harness.js"></script>' : ''}
${spec.script ? `<script>${spec.script}</script>` : ''}
</body></html>`;
}

/** A page that loads Mermaid and the library as ES modules through an import map. */
export function modulePage(spec: { diagrams: string[]; module: string; harness?: boolean; before?: string }): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>test</title>
<script type="importmap">${JSON.stringify({
    imports: {
      mermaid: '/node_modules/mermaid/dist/mermaid.esm.min.mjs',
      'mermaid-stepper': '/dist/index.js',
      'mermaid-stepper/mermaid': '/dist/mermaid.js',
    },
  })}</script></head>
<body>
${spec.before ?? ''}
<div id="wrap">
${diagramsHtml(spec.diagrams)}
</div>
${RECORD_EVENTS}
${spec.harness ? '<script src="/test-dist/harness.js"></script>' : ''}
<script type="module">${spec.module}</script>
</body></html>`;
}
