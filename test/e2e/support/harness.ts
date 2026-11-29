/*
 * Helpers loaded into test pages as `window.__T`. They read what is on the page; they are not
 * part of the library.
 */
import { parse } from '../../../src/script/parse.js';
import { distanceToBox, readDiagram as readAs, type Part, type Point } from '../../../src/diagram/read.js';
import type { DiagramKind } from '../../../src/script/types.js';
import { elementSource } from '../../../src/intercept/source.js';

export { parse };

/** The kind of diagram Mermaid says it drew (its aria-roledescription); a drawing without one is read as a flowchart. */
const KIND_BY_ROLE: Record<string, DiagramKind> = {
  'flowchart-v2': 'flowchart', flowchart: 'flowchart', 'flowchart-elk': 'flowchart',
  stateDiagram: 'stateDiagram', state: 'stateDiagram',
  class: 'classDiagram', classDiagram: 'classDiagram',
  er: 'erDiagram', requirement: 'requirementDiagram', block: 'block',
  swimlane: 'swimlane', usecase: 'usecase', agentflow: 'agentflow',
  sequence: 'sequenceDiagram', gantt: 'gantt', journey: 'journey', timeline: 'timeline', gitGraph: 'gitGraph', kanban: 'kanban',
};

export function kindOf(svg: SVGSVGElement): DiagramKind {
  return KIND_BY_ROLE[svg.getAttribute('aria-roledescription') ?? ''] ?? 'flowchart';
}

/** The source of each diagram on the page, by the id of its element, kept before Mermaid draws it. */
const SOURCES = new Map<string, string>();
for (const el of Array.from(document.querySelectorAll<HTMLElement>('pre.mermaid[id]'))) SOURCES.set(el.id, elementSource(el));

/** The source a drawing was drawn from: that of the element it is in, or '' for a drawing made by hand. */
function sourceOf(svg: SVGSVGElement): string {
  for (let e: Element | null = svg; e; e = e.parentElement) {
    const source = e.id === '' ? undefined : SOURCES.get(e.id);
    if (source !== undefined) return source;
  }
  return '';
}

/** Reads a drawing as the kind Mermaid says it is, with the source it was drawn from (or `source`). */
export function readDiagram(svg: SVGSVGElement, source = sourceOf(svg)) {
  return readAs(svg, kindOf(svg), source);
}

/** Node IDs (sorted) and edges as "a|b" (sorted) read from a drawing as a diagram of `kind`. */
export function idsAs(target: Element | string, kind: DiagramKind): { nodes: string[]; edges: string[] } {
  const svg = svgIn(target);
  const map = readAs(svg, kind, sourceOf(svg));
  if (!map) return { nodes: [], edges: [] };
  return { nodes: [...map.nodes.keys()].sort(), edges: map.edges.map((e) => [e.from, e.to].sort().join('|')).sort() };
}

export interface Box { x0: number; y0: number; x1: number; y1: number }

function svgIn(target: Element | string): SVGSVGElement {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  const svg = el instanceof SVGSVGElement ? el : el?.querySelector('svg');
  if (!svg) throw new Error(`no svg in ${String(target)}`);
  return svg as SVGSVGElement;
}

/** True when a drawing can be read as a diagram of `kind`. */
export function readableAs(target: Element | string, kind: DiagramKind): boolean {
  const svg = svgIn(target);
  return readAs(svg, kind, sourceOf(svg)) !== null;
}

/** Node boxes (in the coordinates of the outer svg) by node ID. */
export function nodes(target: Element | string): Record<string, Box> {
  const map = readDiagram(svgIn(target));
  const out: Record<string, Box> = {};
  if (!map) return out;
  for (const [id, n] of map.nodes) out[id] = { x0: n.x0, y0: n.y0, x1: n.x1, y1: n.y1 };
  return out;
}

/** Edges as "from>to" with their points. */
export function edges(target: Element | string): { from: string; to: string; points: Point[] }[] {
  const map = readDiagram(svgIn(target));
  return map ? map.edges.map((e) => ({ from: e.from, to: e.to, points: e.points })) : [];
}

export interface ItemSeen { x: number; y: number; visible: boolean; opacity: number; label: string }

/** The items the overlay shows, by item ID. */
export function items(target: Element | string): Record<string, ItemSeen> {
  const svg = svgIn(target);
  const out: Record<string, ItemSeen> = {};
  for (const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-ms-item]'))) {
    const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute('transform') ?? '');
    out[g.getAttribute('data-ms-item') as string] = {
      x: m ? Number(m[1]) : NaN,
      y: m ? Number(m[2]) : NaN,
      visible: g.getAttribute('display') !== 'none' && Number(g.getAttribute('opacity') ?? '1') > 0,
      opacity: Number(g.getAttribute('opacity') ?? '1'),
      label: g.querySelector('text')?.textContent ?? '',
    };
  }
  return out;
}

/** The node nearest to each visible item: where the item sits. */
export function itemNodes(target: Element | string): Record<string, string> {
  const boxes = nodes(target);
  const out: Record<string, string> = {};
  for (const [id, it] of Object.entries(items(target))) {
    if (!it.visible) continue;
    let best = '';
    let bestDistance = Infinity;
    for (const [node, box] of Object.entries(boxes)) {
      const d = distanceToBox(box, [it.x, it.y]);
      if (d < bestDistance) {
        bestDistance = d;
        best = node;
      }
    }
    out[id] = best;
  }
  return out;
}

/**
 * How far an item is from the way between two nodes along an edge: the edge's points with each
 * node's centre added at its end. `rise` (how far above its node the item rests) is taken away
 * first, since items keep that height while they travel.
 */
export function routeDistance(item: Point, rise: number, from: Box, to: Box, edge: Point[]): number {
  const c = (b: Box): Point => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  return distanceToPolyline([item[0], item[1] - rise], [c(from), ...edge, c(to)]);
}

export function distanceToPolyline(p: Point, points: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const u = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    best = Math.min(best, Math.hypot(p[0] - (a[0] + u * dx), p[1] - (a[1] + u * dy)));
  }
  return best;
}

/** Errors shown on the page for a diagram, from its own list or the list after it. */
export function shownErrors(id: string): { kind: string; line: number | null; text: string }[] {
  const host = document.getElementById(id);
  if (!host) return [];
  const inside = host.querySelector('[data-ms-part="errors"]');
  const after = host.nextElementSibling?.matches('[data-ms-part="errors"]') ? host.nextElementSibling : null;
  const box = inside ?? after;
  if (!box || (box as HTMLElement).hidden) return [];
  return Array.from(box.querySelectorAll('li')).map((li) => ({
    kind: li.getAttribute('data-ms-kind') ?? '',
    line: li.hasAttribute('data-ms-line') ? Number(li.getAttribute('data-ms-line')) : null,
    text: li.textContent ?? '',
  }));
}

/** Node IDs (sorted) and edges as "from>to" (sorted) read from a diagram. `unordered` writes edges as "a|b". */
export function ids(target: Element | string, unordered = false): { nodes: string[]; edges: string[] } {
  const map = readDiagram(svgIn(target));
  if (!map) return { nodes: [], edges: [] };
  return {
    nodes: [...map.nodes.keys()].sort(),
    edges: map.edges.map((e) => (unordered ? [e.from, e.to].sort().join('|') : `${e.from}>${e.to}`)).sort(),
  };
}

export interface Rect { x0: number; y0: number; x1: number; y1: number }

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
};

/**
 * True when an element can be seen: its box on screen is not empty (a line's may be flat) and lies at least partly inside
 * the SVG's viewport, and neither it nor any element around it is hidden by `display`, by
 * `visibility` or by an opacity of 0, whether set by an attribute or by CSS.
 */
export function isSeen(el: Element): boolean {
  const svg = el.closest('svg');
  const r = el.getBoundingClientRect();
  // A straight line has a box of no height (or width); anything else needs both.
  const line = el instanceof SVGPathElement || el instanceof SVGLineElement || el instanceof SVGPolylineElement;
  if (line ? !(r.width > 0 || r.height > 0) : !(r.width > 0 && r.height > 0)) return false;
  if (svg) {
    const v = svg.getBoundingClientRect();
    if (r.right <= v.left || r.left >= v.right || r.bottom <= v.top || r.top >= v.bottom) return false;
  }
  if (getComputedStyle(el).visibility !== 'visible') return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const style = getComputedStyle(e);
    if (style.display === 'none' || Number(style.opacity) <= 0) return false;
    if (e.getAttribute('display') === 'none' || Number(e.getAttribute('opacity') ?? '1') <= 0) return false;
  }
  return true;
}

/** How many units of the SVG's own coordinates one pixel on screen is. */
export function unitsPerPixel(target: Element | string): number {
  const ctm = svgIn(target).getScreenCTM();
  return ctm ? 1 / Math.hypot(ctm.a, ctm.b) : 1;
}

/**
 * Where things are on screen, read with getBoundingClientRect and not through the library's own
 * coordinates: the SVG, each node (by node ID), and each item that can be seen (its tag).
 */
export function onScreen(target: Element | string): { svg: Rect; nodes: Record<string, Rect>; items: Record<string, Rect> } {
  const svg = svgIn(target);
  const map = readDiagram(svg);
  const nodes: Record<string, Rect> = {};
  if (map) for (const [id, n] of map.nodes) nodes[id] = rectOf(n.element);
  const items: Record<string, Rect> = {};
  for (const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-ms-item]'))) {
    const rect = g.querySelector('rect') as SVGRectElement;
    if (isSeen(rect)) items[g.getAttribute('data-ms-item') as string] = rectOf(rect);
  }
  return { svg: rectOf(svg), nodes, items };
}

/** A part of a drawing, by its role and its place among the parts of that role ("task:2"). */
function roleKeys(parts: Part[]): Map<string, string> {
  const count = new Map<string, number>();
  const keys = new Map<string, string>();
  for (const p of parts) {
    const n = (count.get(p.role) ?? 0) + 1;
    count.set(p.role, n);
    keys.set(p.key, `${p.role}:${n}`);
  }
  return keys;
}

export interface Reading {
  readable: boolean;
  /** For each role, the parts in their order as [ID, text]. */
  byRole: Record<string, [string | null, string][]>;
  /** What each part is drawn within, as "role#n" (null when nothing). */
  within: Record<string, string | null>;
  /** How many elements each part hides with it. */
  with: Record<string, number>;
  /** The numbers `#n` gives, in the order of the parts. */
  numbers: (number | null)[];
  links: string[];
  doubt: string | null;
  /** True when the SVG is the same before and after reading. */
  same: boolean;
}

/** What reading a drawing as the kind it says it is gives, as plain data; with `source`, read with that source instead of the one it was drawn from. */
export function reading(target: Element | string, source?: string): Reading {
  const svg = svgIn(target);
  const before = svg.outerHTML;
  const map = readDiagram(svg, source);
  const same = svg.outerHTML === before;
  if (!map) return { readable: false, byRole: {}, within: {}, with: {}, numbers: [], links: [], doubt: null, same };
  const keys = roleKeys(map.parts);
  const byRole: Reading['byRole'] = {};
  const within: Reading['within'] = {};
  const withCount: Reading['with'] = {};
  for (const p of map.parts) {
    (byRole[p.role] ??= []).push([p.id, p.text ?? '']);
    const k = keys.get(p.key) as string;
    within[k] = p.within.length === 1 ? keys.get(p.within[0] as string) ?? null : p.within.length === 0 ? null : p.within.map((w) => keys.get(w)).join(',');
    withCount[k] = p.with.length;
  }
  return {
    readable: true, byRole, within, with: withCount, numbers: map.parts.map((p) => p.number), same,
    links: map.links.map((l) => `${keys.get(l.from)}>${keys.get(l.to)}`), doubt: map.doubt,
  };
}

/**
 * True when an element of a part can be seen: it is not hidden in any way, and its box on screen
 * has some width or height (a time point's dotted line has no width).
 */
function shows(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 || r.height > 0) || getComputedStyle(el).visibility !== 'visible') return false;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const style = getComputedStyle(e);
    if (style.display === 'none' || Number(style.opacity) <= 0 || e.getAttribute('display') === 'none') return false;
  }
  return true;
}

/** True when every element of a part that has a box on screen can be seen (Mermaid 11 draws an empty label with no box for an edge with no text). */
function allShow(elements: Element[]): boolean {
  return elements.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 || r.height > 0; }).every(shows);
}

export interface PartSeen {
  key: string;
  role: string;
  text: string | null;
  /** Every element hidden with it can be seen. */
  seen: boolean;
  /** No element hidden with it can be seen, and each is `visibility: hidden`, with all that is in it. */
  hidden: boolean;
  /** The opacity it is drawn with: its own, times that of the elements it is in. */
  opacity: number;
  /** It has an outline drawn over it that can be seen. */
  outlined: boolean;
  /** The box of that outline, and of the part, in the coordinates of the SVG. */
  outline: Box | null;
  box: Box;
  /** The outline (or the part) lies inside the SVG's viewBox. */
  inside: boolean;
}

/** How each part of a drawing is shown now, by its role and number ("task:2"). */
export function partsSeen(target: Element | string): Record<string, PartSeen> {
  const svg = svgIn(target);
  const map = readDiagram(svg);
  const out: Record<string, PartSeen> = {};
  if (!map) return out;
  const keys = roleKeys(map.parts);
  const vb = svg.viewBox.baseVal;
  const opacityOf = (el: Element) => {
    let o = 1;
    for (let e: Element | null = el; e && e !== svg; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o;
  };
  const hiddenAll = (el: Element) => getComputedStyle(el).visibility === 'hidden' && Array.from(el.querySelectorAll('*')).every((c) => getComputedStyle(c).visibility === 'hidden');
  for (const p of map.parts) {
    const key = keys.get(p.key) as string;
    const g = svg.querySelector(`[data-ms-outline="${CSS.escape(p.key)}"]`) as SVGGElement | null;
    const outlined = !!g && isSeen(g.lastElementChild ?? g);
    let outline: Box | null = null;
    if (g && outlined) {
      const bb = g.getBBox();
      outline = { x0: bb.x, y0: bb.y, x1: bb.x + bb.width, y1: bb.y + bb.height };
    }
    const b = outline ?? p.box;
    out[key] = {
      key, role: p.role, text: p.text,
      seen: allShow(p.with),
      hidden: p.with.every((el) => !shows(el) && hiddenAll(el)),
      opacity: Math.min(...p.with.map(opacityOf)),
      outlined, outline, box: p.box,
      inside: b.x0 >= vb.x - 0.5 && b.y0 >= vb.y - 0.5 && b.x1 <= vb.x + vb.width + 0.5 && b.y1 <= vb.y + vb.height + 0.5,
    };
  }
  return out;
}

/** Whether each line between two parts can be seen, as "from>to" by role and number. */
export function linksSeen(target: Element | string): { link: string; seen: boolean }[] {
  const svg = svgIn(target);
  const map = readDiagram(svg);
  if (!map) return [];
  const keys = roleKeys(map.parts);
  return map.links.map((l) => ({ link: `${keys.get(l.from)}>${keys.get(l.to)}`, seen: allShow(l.with) }));
}
