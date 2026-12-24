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
  pie: 'pie', xychart: 'xychart', quadrantChart: 'quadrantChart', radar: 'radar', packet: 'packet', venn: 'venn', cynefin: 'cynefin', sankey: 'sankey', treemap: 'treemap',
  sequence: 'sequenceDiagram', gantt: 'gantt', journey: 'journey', timeline: 'timeline', gitGraph: 'gitGraph', kanban: 'kanban',
  mindmap: 'mindmap', treeView: 'treeView', ishikawa: 'ishikawa', architecture: 'architecture', c4: 'c4', eventmodeling: 'eventmodeling', wardley: 'wardley',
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
export function readDiagram(svg: SVGSVGElement, source = sourceOf(svg), why?: (reason: string) => null) {
  return readAs(svg, kindOf(svg), source, why);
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

export interface PartSeen {
  key: string;
  role: string;
  text: string | null;
  /** It has an outline drawn over it that can be seen. */
  outlined: boolean;
  /** The box of that outline, and of the part, in the coordinates of the SVG. */
  outline: Box | null;
  box: Box;
  /** The outline (or the part) lies inside the SVG's viewBox. */
  inside: boolean;
}

/**
 * Where each part of a drawing is and whether it is outlined, by its role and number ("task:2").
 * Whether a part can be seen is not read here, by the library's own reading of the drawing: see
 * `drawnTexts`, which looks at what the page shows.
 */
export function partsSeen(target: Element | string): Record<string, PartSeen> {
  const svg = svgIn(target);
  const map = readDiagram(svg);
  const out: Record<string, PartSeen> = {};
  if (!map) return out;
  const keys = roleKeys(map.parts);
  const vb = svg.viewBox.baseVal;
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
      key, role: p.role, text: p.text, outlined, outline, box: p.box,
      inside: b.x0 >= vb.x - 0.5 && b.y0 >= vb.y - 0.5 && b.x1 <= vb.x + vb.width + 0.5 && b.y1 <= vb.y + vb.height + 0.5,
    };
  }
  return out;
}

/**
 * How a text of the drawing is shown: every element Mermaid drew it with can be seen ('shown'),
 * can be seen but is fading in or out ('faded'; not the opacity Mermaid gives some texts, the axis
 * of a Gantt chart say), is hidden with all it holds ('hidden'), or some can be seen and some
 * cannot ('mixed').
 */
export type TextShown = 'shown' | 'faded' | 'hidden' | 'mixed';

/**
 * How each text Mermaid drew is shown now (its labels, titles and the texts on its lines; not the
 * overlay's), read from the computed style of the elements on the page, not by the library: a
 * part the library does not know of, or does not hide with another, shows here as it is drawn. A
 * text broken into lines is read with a space between them.
 */
export function drawnTexts(target: Element | string): Record<string, TextShown> {
  const svg = svgIn(target);
  const states = new Map<string, Set<TextShown>>();
  const elements = Array.from(svg.querySelectorAll('text, foreignObject')).filter((e) => !e.closest('.ms-overlay') && !e.parentElement?.closest('text, foreignObject'));
  for (const el of elements) {
    // A text drawn a <tspan> a line, or a <tspan> a line holding a <tspan> a word: the innermost ones.
    const lines = el.localName === 'text' && el.querySelector('tspan') ? Array.from(el.querySelectorAll('tspan')).filter((t) => !t.querySelector('tspan')).map((t) => t.textContent ?? '') : [el.textContent ?? ''];
    const text = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (text === '') continue;
    const hidden = getComputedStyle(el).visibility === 'hidden' && Array.from(el.querySelectorAll('*')).every((c) => getComputedStyle(c).visibility === 'hidden');
    let state: TextShown = hidden ? 'hidden' : 'shown';
    if (!hidden) {
      let opacity = 1;
      let fading = false;
      for (let e: Element | null = el; e && e !== svg; e = e.parentElement) {
        opacity *= Number(getComputedStyle(e).opacity);
        fading ||= e.hasAttribute('data-ms-fade');
      }
      if (getComputedStyle(el).visibility !== 'visible' || opacity <= 0) state = 'mixed';
      else if (fading && opacity < 1) state = 'faded';
    }
    const seen = states.get(text) ?? new Set<TextShown>();
    seen.add(state);
    states.set(text, seen);
  }
  const out: Record<string, TextShown> = {};
  for (const [text, seen] of states) out[text] = seen.size === 1 ? [...seen][0] as TextShown : 'mixed';
  return out;
}

/**
 * What attaching the library to the drawing in `target` with `source` costs, Mermaid's drawing
 * left out: the best time of three attempts (with the style of the page worked out, as the browser
 * must before it shows the picture), the work, as the number of times the library asks the browser
 * where an element is and how large (`getScreenCTM`, `getBBox`, `getBoundingClientRect`), the
 * points it reads along lines (`getPointAtLength`), the parts read, and the mistakes of the player
 * (`null` when none attached).
 */
export function attachCost(target: Element | string, source: string): { ms: number; work: number; points: number; parts: number; errors: string[] | null } {
  const el = (typeof target === 'string' ? document.querySelector(target) : target) as HTMLElement;
  const parts = readDiagram(svgIn(el), source)?.parts.length ?? 0;
  const graphics = SVGGraphicsElement.prototype;
  const geometry = SVGGeometryElement.prototype;
  const elements = Element.prototype;
  const kept = { ctm: graphics.getScreenCTM, bbox: graphics.getBBox, rect: elements.getBoundingClientRect, point: geometry.getPointAtLength };
  let asks = 0;
  let pointsAsked = 0;
  graphics.getScreenCTM = function (this: SVGGraphicsElement) { asks++; return kept.ctm.call(this); };
  graphics.getBBox = function (this: SVGGraphicsElement, o?: SVGBoundingBoxOptions) { asks++; return kept.bbox.call(this, o); };
  elements.getBoundingClientRect = function (this: Element) { asks++; return kept.rect.call(this); };
  geometry.getPointAtLength = function (this: SVGGeometryElement, d: number) { pointsAsked++; return kept.point.call(this, d); };
  let ms = Infinity;
  let work = 0;
  let points = 0;
  let errors: string[] | null = null;
  try {
    for (let k = 0; k < 3; k++) {
      window.mermaidStepper.get(el)?.destroy();
      asks = 0;
      pointsAsked = 0;
      const t0 = performance.now();
      const player = window.mermaidStepper.attach(el, source);
      void document.documentElement.offsetHeight;
      ms = Math.min(ms, performance.now() - t0);
      work = asks;
      points = pointsAsked;
      errors = player ? player.errors.map((e) => e.kind) : null;
    }
  } finally {
    graphics.getScreenCTM = kept.ctm;
    graphics.getBBox = kept.bbox;
    elements.getBoundingClientRect = kept.rect;
    geometry.getPointAtLength = kept.point;
  }
  return { ms, work, points, parts, errors };
}

/** The best time of three to read the parts of the drawing in `target` with `source`, without attaching. */
export function readCost(target: Element | string, source: string): { ms: number; parts: number } {
  const svg = svgIn(target);
  let ms = Infinity;
  let parts = 0;
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    parts = readDiagram(svg, source)?.parts.length ?? 0;
    ms = Math.min(ms, performance.now() - t0);
  }
  return { ms, parts };
}

/** The edges read from the drawing in `target` with `source`, and the points along all of them. */
export function edgePoints(target: Element | string, source?: string): { edges: number; points: number } {
  const edges = readDiagram(svgIn(target), source)?.edges ?? [];
  return { edges: edges.length, points: edges.reduce((n, e) => n + e.points.length, 0) };
}

/** The shapes Mermaid draws parts with (not the overlay's, not those inside a label). */
const SHAPES = 'rect, path, circle, ellipse, polygon, polyline, line';

/** The text an element of the drawing shows, its lines with a space between them. */
function textOf(el: Element): string {
  const lines = el.localName === 'text' && el.querySelector('tspan') ? Array.from(el.querySelectorAll('tspan')).map((t) => t.textContent ?? '') : [el.textContent ?? ''];
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * The shapes of the drawing (boxes, bands, bars, lines: Mermaid's own, not the overlay's) shown
 * otherwise than the text they go with: either can be seen and the other is hidden. Which text a
 * shape goes with is read from how Mermaid draws, not by the library:
 *
 * - a group with one text (a node and its label, an event of a timeline and its box, a card), or
 *   with several that are all hidden (a box with its name and its value): each shape in it;
 * - a task of a Gantt chart: its bar and its text, which have one id;
 * - a participant of a sequence diagram: its life line and its box, which have one data-id.
 *
 * Each is listed as "<the text>: <the shape> is <seen or hidden>".
 */
export function shapesApart(target: Element | string): string[] {
  const svg = svgIn(target);
  const own = (e: Element) => !e.closest('.ms-overlay') && !e.closest('foreignObject') && !e.closest('defs, marker');
  const hidden = (e: Element) => getComputedStyle(e).visibility === 'hidden';
  const sized = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 || r.height > 0; };
  const out: string[] = [];
  const apart = (text: Element, shape: Element) => {
    if (hidden(shape) === hidden(text)) return;
    out.push(`${textOf(text)}: ${shape.localName}${shape.getAttribute('class') ? `.${(shape.getAttribute('class') as string).split(/\s+/)[0]}` : ''} is ${hidden(shape) ? 'hidden' : 'seen'}`);
  };
  for (const g of Array.from(svg.querySelectorAll('g')).filter(own)) {
    const texts = Array.from(g.querySelectorAll('text, foreignObject')).filter((t) => !t.closest('.ms-overlay') && !t.parentElement?.closest('text, foreignObject') && textOf(t) !== '');
    // A group of one text, or of several that are all hidden (a box with its name and its value).
    if (texts.length === 0 || (texts.length > 1 && !texts.every(hidden))) continue;
    const text = texts[0] as Element;
    for (const shape of Array.from(g.querySelectorAll(SHAPES)).filter((e) => own(e) && !e.closest('text') && sized(e))) apart(text, shape);
  }
  const prefix = svg.id === '' ? '' : `${svg.id}-`;
  const texts = new Map<string, Element[]>();
  for (const t of Array.from(svg.querySelectorAll('text[id]'))) texts.set(t.id, [...(texts.get(t.id) ?? []), t]);
  for (const bar of Array.from(svg.querySelectorAll('rect.task'))) {
    const text = texts.get(`${bar.id}-text`)?.shift();
    if (text && bar.id.startsWith(prefix)) apart(text, bar);
  }
  for (const life of Array.from(svg.querySelectorAll('line[data-et="life-line"]'))) {
    const box = svg.querySelector(`[data-et="participant"][data-id="${CSS.escape(life.getAttribute('data-id') ?? '')}"]`);
    const label = box ? Array.from(box.querySelectorAll('text')).find((t) => textOf(t) !== '') : undefined;
    if (label) apart(label, life);
  }
  return out;
}

/** The texts of the drawing shown in a way (`drawnTexts`), sorted. */
export function textsShown(target: Element | string, how: TextShown): string[] {
  return Object.entries(drawnTexts(target)).filter(([, s]) => s === how).map(([t]) => t).sort();
}

/** A shape of Mermaid's own drawing, told by what the drawing says of it, not by the library. */
export interface Traced {
  tag: string;
  classes: string[];
  /** Its id, or that of the nearest element around it that has one, without the id of the svg before it. */
  id: string;
  /** The fill it is painted with, as the page works it out. */
  fill: string;
  /** The texts of the nearest group around it that shows any, joined by " | ". */
  text: string;
  /** Whether the page hides it. */
  hidden: boolean;
}

function describeShape(svg: SVGSVGElement, el: Element): Traced {
  let id = '';
  for (let e: Element | null = el; e && e !== svg && id === ''; e = e.parentElement) id = e.id;
  if (svg.id !== '' && id.startsWith(`${svg.id}-`)) id = id.slice(svg.id.length + 1);
  let text = '';
  for (let e: Element | null = el.parentElement; e && e !== svg && text === ''; e = e.parentElement) {
    const texts = Array.from(e.querySelectorAll('text, foreignObject')).filter((t) => !t.closest('.ms-overlay') && !t.parentElement?.closest('text, foreignObject'));
    text = texts.map(textOf).filter((t) => t !== '').join(' | ');
  }
  return { tag: el.localName, classes: (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean), id, fill: getComputedStyle(el).fill, text, hidden: getComputedStyle(el).visibility === 'hidden' };
}

/** The shapes of Mermaid's own drawing a selector finds (not the overlay's, not those inside a label), as the drawing tells them. */
export function shapesDrawn(target: Element | string, selector: string): Traced[] {
  const svg = svgIn(target);
  return Array.from(svg.querySelectorAll(selector)).filter((e) => !e.closest('.ms-overlay') && !e.closest('foreignObject')).map((e) => describeShape(svg, e));
}

/** The attributes that give each kind of shape its geometry. */
const GEOMETRY_OF: Record<string, string[]> = {
  rect: ['x', 'y', 'width', 'height'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], line: ['x1', 'y1', 'x2', 'y2'],
  path: ['d'], polygon: ['points'], polyline: ['points'],
};

/** The box of a shape on screen, from its geometry (its stroke left out). */
function screenBox(el: SVGGraphicsElement): Rect | null {
  const m = el.getScreenCTM();
  let b: DOMRect;
  try {
    b = el.getBBox();
  } catch {
    return null;
  }
  if (!m) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]] as const) {
    xs.push(m.a * x + m.c * y + m.e);
    ys.push(m.b * x + m.d * y + m.f);
  }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * For each outline that can be seen (by the key of the part it lights), the shapes of Mermaid's own
 * drawing it traces: for each line of the outline, the shape of the same kind and the same geometry
 * that lies at the same place on screen, within a pixel. Which shape that is is read from the page
 * alone, not through the library's reading of the drawing; a line that traces no shape of the
 * drawing (the box drawn around a part that has no shape of its own) is listed as a "box".
 */
export function outlinesTrace(target: Element | string): Record<string, Traced[]> {
  const svg = svgIn(target);
  const own = Array.from(svg.querySelectorAll<SVGGraphicsElement>(SHAPES)).filter((e) => !e.closest('.ms-overlay') && !e.closest('foreignObject') && !e.closest('defs, marker, mask, clipPath'));
  const boxes = new Map<Element, Rect | null>();
  const out: Record<string, Traced[]> = {};
  for (const g of Array.from(svg.querySelectorAll<SVGGElement>('[data-ms-outline]'))) {
    const traces = Array.from(g.querySelectorAll<SVGGraphicsElement>('.ms-trace'));
    if (traces.length === 0 || !isSeen(traces[0] as Element)) continue;
    out[g.getAttribute('data-ms-outline') as string] = traces.map((trace) => {
      const at = screenBox(trace);
      const names = GEOMETRY_OF[trace.localName] ?? [];
      const match = at && own.find((e) => {
        if (e.localName !== trace.localName || names.some((n) => e.getAttribute(n) !== trace.getAttribute(n))) return false;
        if (!boxes.has(e)) boxes.set(e, screenBox(e));
        const b = boxes.get(e);
        return !!b && Math.abs(b.x0 - at.x0) <= 1 && Math.abs(b.y0 - at.y0) <= 1 && Math.abs(b.x1 - at.x1) <= 1 && Math.abs(b.y1 - at.y1) <= 1;
      });
      return match ? describeShape(svg, match) : { tag: 'box', classes: [], id: '', fill: '', text: '', hidden: false };
    });
  }
  return out;
}

/** Whether a drawing is read with `source`, as the kind it says it is; what its reader says did not match is added to `said`. */
export function readWhy(svg: SVGSVGElement, source: string, said: string[]): boolean {
  return readAs(svg, kindOf(svg), source, (reason) => {
    said.push(reason);
    return null;
  }) !== null;
}

/** A line of a drawing that is drawn (on screen, in the units of the screen). */
export interface LineSeen {
  /** Where it comes in the order things are painted (a later number is painted over an earlier one). */
  order: number;
  overlay: boolean;
  from: Point;
  to: Point;
  stroke: string;
  width: number;
}

/** An arrowhead (an end mark, as the browser draws it) of a line that is drawn. */
export interface HeadSeen {
  /** The order of the line it is drawn by. */
  order: number;
  overlay: boolean;
  /** Which end of the line it is at, and where the line ends there (on screen). */
  end: 'start' | 'end';
  vertex: Point;
  /** The way out of the line at that end, as a unit vector on screen. */
  out: Point;
  /** How far the head reaches out of the vertex along `out` (its tip), and how far back it reaches into the line (its base). */
  tip: number;
  base: number;
  /** What its shapes are painted with: the fill and the stroke of each that has one. */
  paints: { fill: string; stroke: string }[];
  /** The stroke of the line it is on. */
  stroke: string;
}

/** What is drawn as a line, or as the head of one the overlay draws itself; both are counted in the order the browser paints them. */
const DRAWN = 'path, line, polyline, polygon.ms-arrow';
const NOT_DRAWN = 'marker, defs, clipPath, mask, symbol, pattern, linearGradient, radialGradient, filter, style, title, desc';

/** The lines, with their ends in the units of the screen, in the order they are painted. */
export function linesSeen(target: Element | string): LineSeen[] {
  const svg = svgIn(target);
  const found: LineSeen[] = [];
  Array.from(svg.querySelectorAll<SVGGeometryElement>(DRAWN)).forEach((el, order) => {
    if (el.closest(NOT_DRAWN) || !isSeen(el) || el instanceof SVGPolygonElement) return;
    const ctm = el.getScreenCTM();
    if (!ctm) return;
    const length = el.getTotalLength();
    const at = (l: number): Point => {
      const p = el.getPointAtLength(l);
      const q = new DOMPoint(p.x, p.y).matrixTransform(ctm);
      return [q.x, q.y];
    };
    const style = getComputedStyle(el);
    const scale = Math.hypot(ctm.a, ctm.b);
    found.push({ order, overlay: el.closest('.ms-overlay') !== null, from: at(0), to: at(length), stroke: style.stroke, width: (parseFloat(style.strokeWidth) || 0) * scale });
  });
  return found;
}

/**
 * The arrowheads of the lines that are drawn, where the browser puts them: each marker is placed at its
 * end of the line the way the SVG specification says (the point it is anchored by on the line's end,
 * turned along the line, sized by the line's width when its units say so), and its shapes' boxes give how far the head
 * reaches. The painting order is that of the lines in the document, so a head on a line painted later is over one painted earlier.
 */
export function headsSeen(target: Element | string): HeadSeen[] {
  const svg = svgIn(target);
  const found: HeadSeen[] = [];
  Array.from(svg.querySelectorAll<SVGGeometryElement>(DRAWN)).forEach((el, order) => {
    if (el.closest(NOT_DRAWN) || !isSeen(el)) return;
    const ctm = el.getScreenCTM();
    if (!ctm) return;
    const style = getComputedStyle(el);
    if (el instanceof SVGPolygonElement) {
      // The overlay's own head: its tip is where its shape starts, and it points the way the line it is drawn with goes.
      const tipAt = new DOMPoint(0, 0).matrixTransform(ctm);
      const ahead = new DOMPoint(1, 0).matrixTransform(ctm);
      const out = norm([ahead.x - tipAt.x, ahead.y - tipAt.y]);
      const scale = Math.hypot(ctm.a, ctm.b);
      const back = Math.min(...Array.from({ length: el.points.numberOfItems }, (_, i) => el.points.getItem(i).x)) * scale;
      found.push({ order, overlay: true, end: 'end', vertex: [tipAt.x, tipAt.y], out, tip: 0, base: back, paints: [{ fill: style.fill, stroke: 'none' }], stroke: style.fill });
      return;
    }
    const length = el.getTotalLength();
    for (const end of ['start', 'end'] as const) {
      const ref = end === 'start' ? style.markerStart : style.markerEnd;
      const id = /url\(["']?#([^"')]+)["']?\)/.exec(ref)?.[1];
      if (!id) continue;
      const marker = svg.ownerDocument.getElementById(id) as Element | null;
      if (!(marker instanceof SVGMarkerElement)) continue;
      const at = (l: number) => el.getPointAtLength(Math.min(length, Math.max(0, l)));
      const here = at(end === 'start' ? 0 : length);
      const next = at(end === 'start' ? Math.min(0.01, length) : length - Math.min(0.01, length));
      // Along the line, away from the end, in the line's own units.
      const inward = norm([next.x - here.x, next.y - here.y]);
      const outward: Point = [-inward[0], -inward[1]];
      const orient = marker.getAttribute('orient') ?? '0';
      // The marker's x axis: along the line's direction, which at the start end points into the line unless it is reversed.
      const along: Point = end === 'start' ? (orient === 'auto-start-reverse' ? outward : inward) : outward;
      const across: Point = [-along[1], along[0]];
      const units = marker.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : parseFloat(style.strokeWidth) || 1;
      const vb = (marker.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
      const mw = Number(marker.getAttribute('markerWidth') ?? 3);
      const mh = Number(marker.getAttribute('markerHeight') ?? 3);
      const s = (vb.length === 4 && vb.every(Number.isFinite) && (vb[2] as number) > 0 && (vb[3] as number) > 0 ? Math.min(mw / (vb[2] as number), mh / (vb[3] as number)) : 1) * units;
      const refX = Number(marker.getAttribute('refX') ?? 0);
      const refY = Number(marker.getAttribute('refY') ?? 0);
      const toScreen = (p: [number, number]): Point => {
        const q = new DOMPoint(p[0], p[1]).matrixTransform(ctm);
        return [q.x, q.y];
      };
      const vertex = toScreen([here.x, here.y]);
      const out = norm([toScreen([here.x + outward[0], here.y + outward[1]])[0] - vertex[0], toScreen([here.x + outward[0], here.y + outward[1]])[1] - vertex[1]]);
      let tip = -Infinity;
      let base = Infinity;
      const paints: { fill: string; stroke: string }[] = [];
      for (const shape of Array.from(marker.querySelectorAll<SVGGraphicsElement>('path, line, polyline, polygon, rect, circle, ellipse'))) {
        const b = shape.getBBox();
        for (const [x, y] of [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]] as [number, number][]) {
          const dx = (x - refX) * s;
          const dy = (y - refY) * s;
          const q = toScreen([here.x + along[0] * dx + across[0] * dy, here.y + along[1] * dx + across[1] * dy]);
          const proj = (q[0] - vertex[0]) * out[0] + (q[1] - vertex[1]) * out[1];
          tip = Math.max(tip, proj);
          base = Math.min(base, proj);
        }
        const look = getComputedStyle(shape);
        paints.push({ fill: look.fill, stroke: look.strokeWidth === '0px' ? 'none' : look.stroke });
      }
      if (paints.length === 0) continue;
      found.push({ order, overlay: el.closest('.ms-overlay') !== null, end, vertex, out, tip, base, paints, stroke: style.stroke });
    }
  });
  return found;
}

function norm(p: Point): Point {
  const l = Math.hypot(p[0], p[1]) || 1;
  return [p[0] / l, p[1] / l];
}

/** The six colours an item (and what it lights) can have, as the browser makes of them: `rgb(...)`. */
export function tonesOf(target: Element | string): string[] {
  const svg = svgIn(target);
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  svg.appendChild(probe);
  const tones = [1, 2, 3, 4, 5, 6].map((n) => {
    probe.setAttribute('style', `fill: var(--ms-t${n})`);
    return getComputedStyle(probe).fill;
  });
  probe.remove();
  return tones;
}
