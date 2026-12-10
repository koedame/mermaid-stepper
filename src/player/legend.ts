import type { Effect, LegendText } from '../script/types.js';
import { EFFECTS } from '../script/vocabulary.js';
import { htmlEl, svgEl } from './svg.js';

/**
 * The wording of `active` in the kinds whose parts are not nodes (a sequence diagram, a Gantt chart
 * and the other kinds added in 0.3): their parts are lit by their outline.
 */
export const ACTIVE_PARTS = 'A part outlined in colour takes part in what happens in this step.';

/** What each effect means. One effect has one meaning; scripts can reword them with @legend. */
export const LEGEND_TEXT: Record<Effect, string> = {
  item: 'A coloured tag is a thing that flows. While it sits on a node, it is there.',
  move: 'A thick line with an arrow is the path being taken, and its direction.',
  active: 'A coloured node takes part in what is happening now.',
  show: 'Parts appear step by step: one that fades in is new at this step and stays. The Mermaid view shows them all.',
  hide: 'A part that fades out is no longer needed from this step on.',
  slot: 'Dashed boxes are free places: how many more fit.',
  work: 'A bar means time is spent there; its length is the progress.',
  alt: 'A dashed line with × is a path that was not taken.',
  bounce: 'Going and turning back means it only checked, or could not get in.',
  flag: 'A mark on a corner is a result: on a node, the check made there; on a tag, the state of that thing.',
  note: 'Text under a node is its current state.',
  copy: 'A tag coming out of another tag is a copy; the original stays.',
  gone: 'A tag that fades out has done its part and left.',
  drop: 'A tag that disappears and leaves × was lost.',
  value: 'A part whose value changes is drawn again by Mermaid with the new value; the picture moves from the old drawing to the new one. The Mermaid view shows the first values.',
};

type Shape = [keyof SVGElementTagNameMap, Record<string, string | number>];

const T = 'var(--ms-t1)';
const ICONS: Record<Effect, Shape[]> = {
  item: [['rect', { x: 4, y: 2, width: 28, height: 12, rx: 3, fill: T }]],
  move: [['path', { d: 'M2 8H27', stroke: T, 'stroke-width': 2.5 }], ['path', { d: 'M34 8l-8-4v8z', fill: T }]],
  active: [['rect', { x: 3, y: 2, width: 30, height: 12, rx: 3, fill: `color-mix(in srgb, ${T} 12%, var(--ms-surface))`, stroke: T, 'stroke-width': 1.5 }]],
  show: [['rect', { x: 2, y: 3, width: 9, height: 10, rx: 2, fill: 'var(--ms-line)', opacity: 0.25 }], ['rect', { x: 13.5, y: 3, width: 9, height: 10, rx: 2, fill: 'var(--ms-line)', opacity: 0.6 }], ['rect', { x: 25, y: 3, width: 9, height: 10, rx: 2, fill: 'var(--ms-line)' }]],
  hide: [['rect', { x: 2, y: 3, width: 9, height: 10, rx: 2, fill: 'var(--ms-line)' }], ['rect', { x: 13.5, y: 3, width: 9, height: 10, rx: 2, fill: 'var(--ms-line)', opacity: 0.6 }], ['rect', { x: 25, y: 3, width: 9, height: 10, rx: 2, fill: 'var(--ms-line)', opacity: 0.25 }]],
  slot: [['rect', { x: 4, y: 2, width: 28, height: 12, rx: 3, fill: 'none', stroke: 'var(--ms-line)', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }]],
  work: [['rect', { x: 2, y: 6, width: 32, height: 4, rx: 2, fill: 'color-mix(in srgb, var(--ms-line) 35%, var(--ms-surface))' }], ['rect', { x: 2, y: 6, width: 18, height: 4, rx: 2, fill: T }]],
  alt: [['path', { d: 'M2 8H34', stroke: 'var(--ms-muted)', 'stroke-width': 1.5, 'stroke-dasharray': '4 4' }], ['path', { d: 'M14 4l8 8M22 4l-8 8', stroke: 'var(--ms-muted)', 'stroke-width': 2 }]],
  bounce: [['path', { d: 'M3 5H28V11H10', fill: 'none', stroke: T, 'stroke-width': 2 }], ['path', { d: 'M3 11l8-4v8z', fill: T }]],
  flag: [
    ['circle', { cx: 10, cy: 8, r: 6, fill: 'var(--ms-ok)' }], ['path', { d: 'M7 8l2 2 4-4', fill: 'none', stroke: 'var(--ms-surface)', 'stroke-width': 1.6 }],
    ['circle', { cx: 26, cy: 8, r: 6, fill: 'var(--ms-bad)' }], ['path', { d: 'M23.5 5.5l5 5M28.5 5.5l-5 5', stroke: 'var(--ms-surface)', 'stroke-width': 1.6 }],
  ],
  note: [['rect', { x: 6, y: 1, width: 24, height: 8, rx: 2, fill: 'none', stroke: 'var(--ms-line)', 'stroke-width': 1.2 }], ['path', { d: 'M10 13.5H26', stroke: 'var(--ms-ink)', 'stroke-width': 2 }]],
  copy: [['rect', { x: 2, y: 2, width: 15, height: 12, rx: 3, fill: T }], ['rect', { x: 20, y: 2, width: 14, height: 12, rx: 3, fill: T, opacity: 0.45 }]],
  gone: [['rect', { x: 4, y: 2, width: 28, height: 12, rx: 3, fill: T, opacity: 0.3 }]],
  drop: [['rect', { x: 4, y: 2, width: 28, height: 12, rx: 3, fill: T, opacity: 0.3 }], ['path', { d: 'M14 4l8 8M22 4l-8 8', stroke: 'var(--ms-bad)', 'stroke-width': 2 }]],
  value: [['rect', { x: 3, y: 9, width: 8, height: 5, rx: 1.5, fill: 'var(--ms-line)', opacity: 0.4 }], ['rect', { x: 14, y: 5, width: 8, height: 9, rx: 1.5, fill: 'var(--ms-line)', opacity: 0.7 }], ['rect', { x: 25, y: 1, width: 8, height: 13, rx: 1.5, fill: T }]],
};

/**
 * Fills the legend list with the effects the script uses, in a fixed order. `defaults` replaces
 * the default wording of some effects (that of `active` in the kinds whose parts are not nodes).
 */
export function fillLegend(list: HTMLUListElement, used: Set<Effect>, overrides: LegendText[], defaults: Partial<Record<Effect, string>> = {}): void {
  list.replaceChildren();
  const custom = new Map<Effect, string | null>();
  for (const o of overrides) custom.set(o.effect, o.text);
  for (const effect of EFFECTS) {
    if (!used.has(effect) || custom.get(effect) === null) continue;
    const li = htmlEl('li', { 'data-ms-effect': effect }, undefined, list);
    const icon = svgEl('svg', { viewBox: '0 0 36 16', 'aria-hidden': 'true' }, li);
    for (const [name, attrs] of ICONS[effect]) svgEl(name, attrs, icon);
    htmlEl('span', {}, custom.get(effect) ?? defaults[effect] ?? LEGEND_TEXT[effect], li);
  }
}
