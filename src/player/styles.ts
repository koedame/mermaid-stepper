import { TONES } from './colors.js';

/*
 * One stylesheet for every diagram on the page. Rules for the parts around the diagram use
 * :where() so that any rule of the page wins over them; the parts take the page's font and
 * text colour. Colours inside the diagram come from what Mermaid drew (set per diagram as
 * --ms-surface, --ms-ink, --ms-line and --ms-muted), plus six tones for items.
 */
const pageTones = (list: readonly string[]) => list.map((c, k) => `--ms-pt${k + 1}: ${c};`).join(' ');
const tones = (list: readonly string[]) => list.map((c, k) => `--ms-t${k + 1}: ${c};`).join(' ');

const CSS = `
:where(pre:has(> .ms-player, > .ms-errors)) { font-family: inherit; }
:where(.ms-player) {
  ${tones(TONES.light)}
  ${pageTones(TONES.light)}
  --ms-ok: #1a7f4e; --ms-bad: #b3261e; --ms-on-tone: #ffffff; --ms-page-on-tone: #ffffff;
  display: block; white-space: normal; text-align: start; line-height: 1.4;
}
:where(.ms-player.ms-dark) {
  ${tones(TONES.dark)}
  --ms-ok: #62c592; --ms-bad: #f08a80; --ms-on-tone: #12161c;
}
:where(.ms-player.ms-page-dark) {
  ${pageTones(TONES.dark)}
  --ms-page-on-tone: #12161c;
}
:where(.ms-player [data-ms-part="title"]) { font-size: 1.15em; font-weight: 600; }
:where(.ms-player [data-ms-part="claim"]) { margin: 0.2em 0 0; color: color-mix(in srgb, currentColor 72%, transparent); }
:where(.ms-player [data-ms-part="stage"]) { display: block; margin-top: 0.5em; border-radius: 6px; }
:where(.ms-player [data-ms-part="stage"]:focus-visible) { outline: 2px solid var(--ms-pt1); outline-offset: 2px; }
:where(.ms-player [data-ms-part="steps"]) { display: flex; flex-wrap: wrap; gap: 0.375em; align-items: center; list-style: none; margin: 0.75em 0 0; padding: 0; }
:where(.ms-player [data-ms-part="steps"] .ms-group) { font-size: 0.75em; color: color-mix(in srgb, currentColor 70%, transparent); margin-inline: 0.5em 0.1em; }
:where(.ms-player [data-ms-part="steps"] .ms-group:first-child) { margin-inline-start: 0; }
:where(.ms-player [data-ms-part="steps"] button) {
  font: inherit; font-size: 0.8em; color: inherit; background: transparent; cursor: pointer;
  border: 1px solid color-mix(in srgb, currentColor 22%, transparent); border-radius: 999px; padding: 0.2em 0.7em;
}
:where(.ms-player [data-ms-part="steps"] .ms-done button) { border-color: color-mix(in srgb, currentColor 55%, transparent); }
:where(.ms-player [data-ms-part="steps"] button[aria-current="step"]) { background: var(--ms-tone, var(--ms-pt1)); border-color: var(--ms-tone, var(--ms-pt1)); color: var(--ms-page-on-tone); }
:where(.ms-player [data-ms-part="steps"] .ms-n) { font-variant-numeric: tabular-nums; margin-inline-end: 0.35em; }
:where(.ms-player [data-ms-part="caption"]) { margin-top: 0.5em; min-height: 2.8em; }
:where(.ms-player [data-ms-part="caption"] .ms-count) { font-variant-numeric: tabular-nums; color: color-mix(in srgb, currentColor 70%, transparent); margin-inline-end: 0.6em; }
:where(.ms-player [data-ms-part="caption"] .ms-name) { font-weight: 600; color: var(--ms-tone, inherit); margin-inline-end: 0.5em; }
:where(.ms-player .ms-controls) { display: flex; flex-wrap: wrap; gap: 0.5em; align-items: center; margin-top: 0.75em; font-size: 0.9em; }
:where(.ms-player .ms-controls .ms-gap) { flex: 1 1 0; }
:where(.ms-player .ms-controls label) { display: inline-flex; gap: 0.35em; align-items: center; }
:where(.ms-player .ms-controls button, .ms-player .ms-controls select) {
  font: inherit; color: inherit; background: transparent; cursor: pointer;
  border: 1px solid color-mix(in srgb, currentColor 40%, transparent); border-radius: 6px; padding: 0.3em 0.75em;
}
:where(.ms-player .ms-controls select option) { color: initial; }
:where(.ms-player .ms-controls button:disabled) { opacity: 0.4; cursor: default; }
:where(.ms-player .ms-controls [aria-pressed="true"]) { background: color-mix(in srgb, currentColor 14%, transparent); }
:where(.ms-player [data-ms-part="view"]) { display: inline-flex; gap: 0.25em; flex-wrap: wrap; }
:where(.ms-player [data-ms-part="legend"]) { margin-top: 0.75em; font-size: 0.9em; }
:where(.ms-player [data-ms-part="legend"] summary) { cursor: pointer; width: fit-content; }
:where(.ms-player [data-ms-part="legend"] ul) {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 18em), 1fr)); gap: 0.35em 1.25em;
  list-style: none; margin: 0.5em 0 0; padding: 0;
}
:where(.ms-player [data-ms-part="legend"] li) { display: flex; gap: 0.6em; align-items: center; }
:where(.ms-player [data-ms-part="legend"] svg) { flex: none; width: 36px; height: 16px; }
:where(.ms-player :is(button, select, summary, input):focus-visible) { outline: 2px solid var(--ms-pt1); outline-offset: 2px; }
:where(.ms-errors) {
  margin-top: 0.75em; padding: 0.5em 0.9em; border: 1px solid var(--ms-bad, #b3261e); border-radius: 6px;
  color: var(--ms-bad, #b3261e); font-size: 0.9em; white-space: normal;
}
:where(.ms-errors ul) { margin: 0; padding-inline-start: 1.1em; }
:where(.ms-errors .ms-more) { margin: 0.25em 0 0; }
:where(.ms-player .ms-live) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ms-view-mermaid .ms-overlay { display: none; }
/* What is drawn over the diagram never takes a click or a hover meant for Mermaid's nodes. */
.ms-overlay { pointer-events: none; }
.ms-overlay .ms-line-on { fill: none; stroke: var(--ms-tone); stroke-width: 3; stroke-linejoin: round; stroke-linecap: round; }
.ms-overlay .ms-arrow { fill: var(--ms-tone); stroke: var(--ms-surface); stroke-width: 2; stroke-linejoin: round; paint-order: stroke; stroke-dasharray: 0 2 10.31 11 10.31 2; }
.ms-overlay .ms-line-alt { fill: none; stroke: var(--ms-muted); stroke-width: 2; stroke-dasharray: 5 5; }
.ms-overlay .ms-line-alt.ms-consider { stroke: var(--ms-tone); stroke-width: 2.5; }
.ms-overlay .ms-x { font-size: 17px; font-weight: 700; fill: var(--ms-muted); paint-order: stroke; stroke: var(--ms-surface); stroke-width: 5px; }
.ms-overlay .ms-x.ms-bad { fill: var(--ms-bad); }
.ms-overlay .ms-cell { fill: none; stroke: var(--ms-line); stroke-width: 1.2; stroke-dasharray: 3 3; }
.ms-overlay .ms-track { fill: color-mix(in srgb, var(--ms-line) 35%, var(--ms-surface)); stroke: none; }
.ms-overlay .ms-fill { fill: var(--ms-tone); stroke: none; }
.ms-overlay .ms-note { font-size: 12px; font-weight: 600; fill: var(--ms-ink); paint-order: stroke; stroke: var(--ms-surface); stroke-width: 4px; }
.ms-overlay .ms-note.ms-working { fill: var(--ms-tone); }
.ms-overlay .ms-flag circle { fill: var(--ms-muted); stroke: var(--ms-surface); stroke-width: 2; }
.ms-overlay .ms-flag.ms-ok circle { fill: var(--ms-ok); }
.ms-overlay .ms-flag.ms-ng circle { fill: var(--ms-bad); }
.ms-overlay .ms-flag text { font-size: 13px; font-weight: 700; fill: var(--ms-surface); stroke: none; }
.ms-overlay .ms-item rect { fill: var(--ms-tone); stroke: var(--ms-surface); stroke-width: 1.5; }
.ms-overlay .ms-item .ms-label { font-size: 12px; font-weight: 600; fill: var(--ms-on-tone); stroke: none; font-variant-numeric: tabular-nums; }
.ms-overlay .ms-mark circle { fill: var(--ms-muted); stroke: var(--ms-surface); stroke-width: 2; }
.ms-overlay .ms-mark.ms-ok circle { fill: var(--ms-ok); }
.ms-overlay .ms-mark.ms-ng circle { fill: var(--ms-bad); }
.ms-overlay .ms-mark text { font-size: 10px; font-weight: 700; fill: var(--ms-surface); stroke: none; }
.ms-overlay .ms-outline .ms-trace { fill: none; stroke: var(--ms-tone); stroke-linejoin: round; }
.ms-overlay .ms-outline .ms-halo { fill: none; stroke: var(--ms-surface); stroke-linejoin: round; }
.ms-overlay .ms-badge circle, .ms-overlay .ms-badge rect { fill: var(--ms-ink); stroke: var(--ms-surface); stroke-width: 2; }
.ms-overlay .ms-badge text { font-size: 12px; font-weight: 600; fill: var(--ms-surface); stroke: none; font-variant-numeric: tabular-nums; }
`;

const MARK = 'data-mermaid-stepper';

/**
 * Adds the stylesheet once where it reaches `node`: into its shadow root when it is inside one
 * (a page's stylesheets do not reach into a shadow root), otherwise into the document.
 */
export function ensureStyles(node: Node): void {
  const root = node.getRootNode();
  const doc = node.ownerDocument ?? document;
  const inShadow = typeof ShadowRoot === 'function' && root instanceof ShadowRoot;
  const target: Document | ShadowRoot = inShadow ? root : doc;
  if (target.querySelector(`style[${MARK}]`)) return;
  const style = doc.createElement('style');
  style.setAttribute(MARK, '');
  style.textContent = CSS;
  if (inShadow) root.appendChild(style);
  else (doc.head ?? doc.documentElement).appendChild(style);
}
