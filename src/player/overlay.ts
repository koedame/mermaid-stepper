import type { Box, DiagramEdge, DiagramMap, Part, Point } from '../diagram/read.js';
import type { Rides } from '../diagram/kinds/common.js';
import { ownElements } from '../diagram/read.js';
import type { Direction, Mark, Script } from '../script/types.js';
import type { ItemState, Notes, Parts, World } from '../script/timeline.js';
import { isDrawn } from '../script/timeline.js';
import { structureOf } from './resolve.js';
import type { Busy, Move, StepPlan } from './plan.js';
import { ARRIVE, DEPART, declaredLook } from './plan.js';
import { centre, clamp01, ease, edgeBetween, lengthOf, pathBetween, pointAt, shift } from './geometry.js';
import { setAttr, setText, show, svgEl, toneVar } from './svg.js';
import { litPaint, type NodeColors } from './colors.js';

const ITEM_HEIGHT = 24;
const MARK_TEXT: Record<Mark, string> = { ok: '✓', ng: '×', wait: '…' };

/** A side of a node where its items wait, and how large they are drawn there. */
type Side = 'top' | 'bottom' | 'left' | 'right';
interface Place {
  side: Side;
  scale: number;
}

/**
 * The sides tried for the items of a node, in order: the first one where they cover no node and
 * no other node's items is used. Above the node in a left-right diagram, to its right in a
 * top-down one; the side the edges come in from is tried last.
 */
const SIDES: Record<Direction, Side[]> = {
  LR: ['top', 'bottom', 'right', 'left'],
  RL: ['top', 'bottom', 'left', 'right'],
  TB: ['right', 'left', 'bottom', 'top'],
  BT: ['right', 'left', 'top', 'bottom'],
};
/** Sizes tried, each on every side, when no side has room at full size. */
const SCALES = [1, 0.75, 0.5];
/** Space between a node and the items above or below it, beside it, and between two items. */
const GAP_ROW = 6;
const GAP_COLUMN = 8;
const SPACE = 4;
/** Room kept under a node for its note or the label of its bar, above items waiting below it. */
const NOTE_ROOM = 22;
/** How far the outline of the text under a node reaches out of its letters. */
const NOTE_OUTLINE = 2;
/** Points along a path not taken (as fractions of the way) where its × may go, in the order they are tried. */
const CROSS_AT = [0.18, 0.12, 0.25, 0.08, 0.32, 0.05, 0.4, 0.6, 0.75, 0.9];
/** Half the width and half the height of the ×, with its outline. */
const CROSS_HALF: Point = [9, 11];
/** A part that is shown fades in from the start of its step until this point of it. */
const FADE_IN = 0.3;
/** A part that is hidden fades out between these points of its step, as an item that ends does. */
const FADE_OUT: [number, number] = [0.5, 0.75];
/** How far into a step the view has finished moving when the step has a `zoom` (items start to move at `DEPART`, and arrive at `ARRIVE`). */
const ZOOM_DONE = 0.5;
/** The room a zoomed view keeps round the parts it holds: this share of the longer side of their box, and at least this many units of the drawing. */
const ZOOM_MARGIN = 0.12;
const ZOOM_MIN_MARGIN = 16;
/** The parts a view is zoomed to when it is the whole diagram. */
const WHOLE: readonly string[] = [];
type View = [x: number, y: number, w: number, h: number];

/** The parts lit before the first step: none, the same list on every frame. */
const NONE_LIT: readonly string[] = [];
/**
 * How an element of the drawing is hidden or faded: an attribute of a fixed name whose value is a
 * mark made at random for each overlay (never anything from the source, and not one a page or a
 * source can write beforehand: Mermaid keeps `data-*` attributes in labels), which three rules act
 * on, limited to the player's own svg. The rules go into a <style> of the overlay the first time a
 * part is hidden, and the overlay takes the marks off again (in the Mermaid view, the overview and
 * on removal). How far a fade has gone is written in the two rules that fade, in a <style> of their
 * own, so a frame of a fade changes two values there, and the styles of only the elements that fade
 * are worked out again (a value inherited from the diagram's svg would make the browser work out the
 * style of every element of the drawing).
 */
const HIDDEN = 'data-ms-hidden';
const FADE = 'data-ms-fade';
/** The attribute of the parts a `spotlight` dims, with the same kind of random mark as above. */
const DIM = 'data-ms-dim';
/** How much of its opacity a dimmed part keeps once the dimming has finished. */
const DIMMED_OPACITY = 0.3;

/** The rule that hides the elements marked with `mark`, in the player that `scope` selects. */
function hideCss(scope: string, mark: string): string {
  const inside = `${scope} > [data-ms-part="stage"] > svg`;
  return `${inside} [${HIDDEN}="${mark}"], ${inside} [${HIDDEN}="${mark}"] * { visibility: hidden !important; }`;
}

/** The rules that fade the elements marked with `mark` in and out, as far as `fades` says (as written). */
function fadeCss(scope: string, mark: string, fades: [string, string]): string {
  const inside = `${scope} > [data-ms-part="stage"] > svg`;
  return `${inside} [${FADE}="${mark}-in"] { opacity: ${fades[0]} !important; }
${inside} [${FADE}="${mark}-out"] { opacity: ${fades[1]} !important; }`;
}

/** The rule that dims the elements marked with `mark`, to `opacity`. */
function dimCss(scope: string, mark: string, opacity: string): string {
  return `${scope} > [data-ms-part="stage"] > svg [${DIM}="${mark}"] { opacity: ${opacity} !important; }`;
}

/** Sixteen hexadecimal digits made at random. */
function randomMark(): string {
  const words = new Uint32Array(2);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(words);
  else for (let k = 0; k < words.length; k++) words[k] = Math.floor(Math.random() * 2 ** 32);
  return Array.from(words, (w) => w.toString(16).padStart(8, '0')).join('');
}

/** How a part (or a line) is drawn at a point of a step. */
type Shown = 'shown' | 'in' | 'out' | 'hidden';
/** Which of two ways of being drawn hides more: a line with a hidden end is hidden. */
const RANK: Record<Shown, number> = { shown: 0, in: 1, out: 2, hidden: 3 };
const worse = (a: Shown, b: Shown): Shown => (RANK[a] >= RANK[b] ? a : b);

/** The width of the outline of a lit part, and of the line in the colour of the surface around it. */
const TRACE = 2.5;
const HALO = 4.5;
/** How far (in the units of the overlay) the surface-coloured copy of an arrowhead reaches beyond the head it covers. */
const HEAD_HALO = 1;
/** How wide on screen a line drawn without a fill is at least to be a band (a flow of a Sankey diagram), outlined along its two edges. */
const BAND = 12;
/** Numbers the masks that outline bands, so that their ids differ on the page. */
let bands = 0;
/** The attributes that give each kind of shape its geometry, copied to draw its outline. */
const GEOMETRY: Record<string, string[]> = {
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polygon: ['points'],
  polyline: ['points'],
  path: ['d'],
};
/** How far an item's mark reaches out of its tag (up and to the right), and room kept around each tag. */
const MARK_OUT = 7;
const MARGIN = 2;

/** What the overlay draws from: the script played out, and where Mermaid put things. */
export interface Scene {
  script: Script;
  worlds: World[];
  notes: Notes;
  plans: StepPlan[];
  busy: Busy[];
  map: DiagramMap;
  itemWidth: number;
  /** The colours of each node as Mermaid drew it, and whether the diagram is a dark one. */
  colors: { nodes: Map<string, NodeColors>; dark: boolean };
}

/** The arrowheads a line has: the ids of Mermaid's markers at its two ends, and the width of the line they are sized by. */
interface Heads {
  start: string | null;
  end: string | null;
  width: number;
}

/** The two copies of a line in an outline (the one round the line and the one in the tone), and the arrowheads they are drawn with. */
interface OutlineHeads extends Heads {
  halo: SVGElement;
  trace: SVGElement;
  /** How many units of the overlay a unit of the line's own is. */
  scale: number;
  /** The tone the heads were last made in. */
  tone: number | null;
}

interface NodeParts {
  track: SVGRectElement;
  fill: SVGRectElement;
  note: SVGTextElement;
  flag: SVGGElement;
  flagText: SVGTextElement;
}

interface CellParts {
  rects: SVGRectElement[];
  /** Where the free places were last drawn: between which two places, and how far along. */
  drawn: string;
}

interface ItemParts {
  g: SVGGElement;
  rect: SVGRectElement;
  label: SVGTextElement;
  mark: SVGGElement;
  markText: SVGTextElement;
}

type PoolKind = 'line' | 'arrow' | 'alt' | 'x';

/**
 * The layer drawn over Mermaid's SVG: items, marks, bars, notes, and the lit-up nodes and
 * edges. It is one `<g>` added at the end of the `svg`; Mermaid's own elements are only
 * styled through a `<style>` inside it, so removing the `<g>` puts everything back.
 */
export class Overlay {
  readonly group: SVGGElement;
  private readonly style: SVGStyleElement;
  private readonly defs: SVGDefsElement;
  private readonly layers: Record<'links' | 'cells' | 'dyn' | 'items' | 'flags' | 'badges', SVGGElement>;
  private readonly nodeParts = new Map<string, NodeParts>();
  private readonly itemParts = new Map<string, ItemParts>();
  private readonly pools: Record<PoolKind, SVGElement[]> = { line: [], arrow: [], alt: [], x: [] };
  private readonly used: Record<PoolKind, number> = { line: 0, arrow: 0, alt: 0, x: 0 };
  /** Toned copies of arrowheads by key, or `null` for an arrowhead that is not in the drawing. */
  private readonly tonedMarkers = new Map<string, string | null>();
  /** The arrowheads of the outlines of lit parts (a message of a sequence diagram has them), by the part's key, and the tone they were last drawn in. */
  private readonly outlineHeads = new Map<string, OutlineHeads[]>();
  private styleText = '';
  /** The bars of `busy`, by node. */
  private readonly bars = new Map<string, Busy[]>();
  /** How each node is painted while lit, by node and tone. */
  private readonly paints = new Map<string, { stroke: string; fill: string | null }>();
  private scene: Scene;
  private readonly boxes: Map<string, Box>;
  private readonly edges: DiagramEdge[];
  private readonly caps = new Map<string, number>();
  private readonly direction: Direction;
  /** The messages items ride (a sequence diagram's), where items wait on them, and the parts lit with each ride. */
  private readonly rides: Rides | null;
  private readonly rests = new Map<string, Box>();
  private readonly litKeys = new WeakMap<StepPlan, readonly string[]>();
  /**
   * Where the items of each node wait (only nodes that items ever wait at, or that have places):
   * a place for each number of places the node shows at some step (its items, or its free places
   * when it has more of those).
   */
  private readonly places = new Map<string, Map<number, Place>>();
  /** The free places of each node with `@cap`. */
  private readonly cells = new Map<string, CellParts>();
  /** The box each node's items can take, places included. */
  private readonly regions = new Map<string, Box>();
  /** Text that items must not cover besides nodes: on edges, and the titles of subgraphs and composite states. */
  private readonly texts: Box[];
  /** The box of the text that may show under each node: its notes and the labels of its bars. */
  private readonly notes = new Map<string, Box>();
  /** Mermaid's edges, each with the box around it, which items should rather not cover. */
  private readonly lines: DiagramEdge[];
  /** For each node, the distance from the centre of one item to the next at full size: the width of the widest item it has. */
  private readonly pitches = new Map<string, number>();
  /** The width of each edge's line as Mermaid drew it, before any is lit; read only where edge ends are notation. */
  private readonly widths = new Map<DiagramEdge, number>();
  /** Every part a script can name, by key, and what is drawn within what. */
  private readonly parts: Map<string, Part>;
  private readonly structure: Parts;
  /** The layer that outlines lit parts, made the first time one is lit (under the items). */
  private lights: SVGGElement | null = null;
  /** The outline of each part that has been lit, by key. */
  private readonly outlines = new Map<string, SVGGElement>();
  /** The elements of the drawing that are hidden or fading now, with how, and the values their attributes had before. */
  private readonly marked = new Map<Element, { shown: Shown; hidden: string | null; fade: string | null }>();
  /** The <style> with the rule that hides, and the one with the rules that fade, made the first time a part is hidden. */
  private hideStyle: SVGStyleElement | null = null;
  private fadeStyle: SVGStyleElement | null = null;
  /** How far the elements that fade in and out have gone, as written in the rules that fade. */
  private fades: [string, string] = ['1', '1'];
  /** The steps and the point of the step the marks were made for (`null` when none are): a frame at the same point changes none. */
  private markedAt: { before: World; after: World; phase: string } | null = null;
  /** Whether any element is fading now. */
  private fading = false;
  /** The elements dimmed by a `spotlight` now, the step they were chosen for, and the <style> that dims them (made when first needed). */
  private dimmed = new Set<Element>();
  private dimmedFor: StepPlan | null = null;
  private dimStyle: SVGStyleElement | null = null;
  private dimOpacity = '1';
  /** The viewBox the picture has when it is not zoomed (the drawing's own, widened for the items), or `null` when the drawing has none, and so cannot be zoomed. */
  private whole: View | null = null;
  /** The view each `zoom` is zoomed to, by the parts it names. */
  private views = new WeakMap<readonly string[], View>();
  /** The outlines shown now, with the style each has, and the parts and tone they were shown for. */
  private shownOutlines = new Map<string, { style: string; fade: string | null }>();
  private litFor: { keys: readonly string[]; tone: number; before: World; after: World; phase: string } | null = null;
  /** The value of the attributes that hide and fade the elements of this overlay's drawing. */
  private readonly hideMark = randomMark();
  /** How many outlines have areas left undrawn, which their masks are numbered by. */
  private clears = 0;
  /** Whether the script hides any part at any step. */
  private hides = false;
  /** Set when a part was to be outlined while the drawing had no layout (it was hidden): the player draws again once it has. */
  waitsForLayout = false;

  /**
   * `scope` is a selector for the player's own wrapper around the SVG. The highlight rules are
   * limited to it rather than to the SVG's id, which two drawings on one page can share.
   */
  constructor(private readonly svg: SVGSVGElement, scene: Scene, private readonly scope: string) {
    this.scene = scene;
    this.boxes = new Map([...scene.map.nodes].map(([id, n]) => [id, n as Box]));
    this.edges = scene.map.edges;
    this.rides = scene.map.rides ?? null;
    // Items wait to the side of a life line, the way they do beside the nodes of a top-down diagram.
    this.direction = this.rides ? 'TB' : scene.script.direction;
    this.texts = [...scene.map.labels, ...scene.map.titles];
    const lines = [...scene.map.edges];
    this.lines = lines;
    this.parts = new Map([...scene.map.parts, ...(this.rides?.extras ?? [])].map((p) => [p.key, p]));
    if (this.rides) {
      // An item waits on the receiver's life line, at the height the arrow ends; the messages' lines are what it should not cover.
      for (const [key, r] of this.rides.messages) {
        const [x, y] = r.rest;
        this.rests.set(key, { x0: x, y0: y, x1: x, y1: y });
        const part = this.parts.get(key) as Part;
        lines.push({ from: key, to: key, get points() { return r.points(); }, box: part.box, element: part.element as SVGPathElement, markerStart: null, markerEnd: null });
      }
    }
    this.structure = structureOf(scene.map);
    if (scene.map.notation) for (const e of scene.map.edges) this.widths.set(e, parseFloat(getComputedStyle(e.element).strokeWidth) || 1);
    for (const c of scene.script.caps) this.caps.set(c.node, c.value);
    this.group = svgEl('g', { class: 'ms-overlay' });
    this.style = svgEl('style', {}, this.group);
    this.defs = svgEl('defs', {}, this.group);
    this.layers = {
      links: svgEl('g', {}, this.group),
      cells: svgEl('g', {}, this.group),
      dyn: svgEl('g', {}, this.group),
      items: svgEl('g', {}, this.group),
      flags: svgEl('g', {}, this.group),
      badges: svgEl('g', {}, this.group),
    };
    // In the drawing from the start: the text under the nodes is measured where it is shown.
    svg.appendChild(this.group);
    for (const [id, box] of this.boxes) {
      const width = Math.max(0, box.x1 - box.x0 - 20);
      const track = svgEl('rect', { class: 'ms-track', x: box.x0 + 10, y: box.y1 - 8, width, height: 4, rx: 2, display: 'none' }, this.layers.dyn);
      const fill = svgEl('rect', { class: 'ms-fill', x: box.x0 + 10, y: box.y1 - 8, width: 0, height: 4, rx: 2, display: 'none' }, this.layers.dyn);
      const note = svgEl('text', { class: 'ms-note', 'data-ms-note': id, x: (box.x0 + box.x1) / 2, y: box.y1 + 16, 'text-anchor': 'middle' }, this.layers.dyn);
      const flag = svgEl('g', { class: 'ms-flag', 'data-ms-flag': id, transform: `translate(${box.x1 - 2},${box.y0 + 2})`, display: 'none' }, this.layers.flags);
      svgEl('circle', { r: 11 }, flag);
      const flagText = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, flag);
      this.nodeParts.set(id, { track, fill, note, flag, flagText });
    }
    this.placeItems();
    this.indexBars();
    this.createItems();
    this.readPaths();
    this.hides = scene.worlds.some((w) => w.hidden.size > 0);
  }

  /** Replaces the played-out script (after steps are pushed). Where items wait is worked out again. */
  setScene(scene: Scene): void {
    this.scene = scene;
    this.markedAt = null;
    this.litFor = null;
    this.hides = scene.worlds.some((w) => w.hidden.size > 0);
    this.placeItems();
    this.indexBars();
    this.createItems();
    this.readPaths();
  }

  /**
   * Reads the points of the edges the script's items travel along, now rather than in the first
   * picture of the step that uses them, so that a step does not start late. Other edges are read
   * only if an item waits near them.
   */
  private readPaths(): void {
    for (const plan of this.scene.plans) {
      for (const m of plan.moves) {
        if (m.copy) continue;
        this.path(m.from, m.via ?? m.to);
        for (const x of m.not) if (this.boxes.has(x)) this.path(m.from, x);
      }
    }
  }

  private indexBars(): void {
    this.bars.clear();
    for (const b of this.scene.busy) {
      const list = this.bars.get(b.node);
      if (list) list.push(b);
      else this.bars.set(b.node, [b]);
    }
  }

  /**
   * Chooses where the items of each node wait, from the drawing and the script alone, so that the
   * same step always gives the same picture. For each node in turn, and for each number of places
   * it shows at some step, the first side (then the first smaller size) where they cover no other
   * node, no text on an edge and no title, nor, at the steps that show that many, the items and
   * free places of the nodes chosen before; at that size, the first such side that no edge passes
   * through, or else the first. When there is none, the one that covers least, at the smallest
   * size. A step that crowds a node so changes nothing at the steps that show fewer. Then makes
   * the free places of `@cap`.
   */
  private placeItems(): void {
    const { worlds, plans, itemWidth } = this.scene;
    this.measureNotes();
    // How many items wait at each node once each step has finished, and the widest of them.
    const waiting = new Map<string, number[]>();
    this.pitches.clear();
    const widen = (node: string, item: ItemState | undefined) => {
      this.pitches.set(node, Math.max(this.pitches.get(node) ?? itemWidth, item?.width ?? itemWidth));
    };
    worlds.forEach((w, k) => {
      for (const [node, q] of w.queues) {
        if (q.length === 0) continue;
        let counts = waiting.get(node);
        if (!counts) waiting.set(node, (counts = new Array<number>(worlds.length).fill(0)));
        counts[k] = q.length;
        for (const item of q) widen(node, w.items.get(item));
      }
    });
    // Where an item appears before moving on, or leaves from, it is shown for a moment, alone.
    const passing = new Set<string>();
    plans.forEach((plan, k) => {
      const before = worlds[k] as World;
      const after = worlds[k + 1] as World;
      for (const [item, t] of plan.touches) {
        if (t.spawnAt === null) continue;
        passing.add(t.spawnAt);
        widen(t.spawnAt, after.items.get(item) ?? before.items.get(item));
      }
      for (const m of plan.moves) {
        passing.add(m.from);
        widen(m.from, before.items.get(m.item) ?? after.items.get(m.item));
      }
    });
    const chosen: { region: Box; shown: (Box | null)[] }[] = [];
    this.places.clear();
    this.regions.clear();
    for (const id of this.boxes.keys()) {
      const queue = waiting.get(id);
      // A node that no item ever waits at, no item passes through and no `@cap` gives places shows none, at any step.
      if (!queue && !passing.has(id) && !this.caps.has(id)) continue;
      // The number of places the node shows after each step, and every number it shows at some point.
      const showing = worlds.map((_, k) => this.shows(id, queue?.[k] ?? 0));
      const counts = new Set(showing.filter((c) => c > 0));
      if (passing.has(id)) counts.add(this.shows(id, 1));
      if (counts.size === 0) continue;
      const byCount = new Map<number, Place>();
      let region: Box | null = null;
      for (const c of counts) {
        const steps = showing.flatMap((n, k) => (n === c ? [k] : []));
        const best = this.choosePlace(id, c, steps, chosen);
        byCount.set(c, best.place);
        region = region ? union(region, best.region) : best.region;
      }
      this.places.set(id, byCount);
      this.regions.set(id, region as Box);
      chosen.push({ region: region as Box, shown: showing.map((c) => (c > 0 ? this.region(id, byCount.get(c) as Place, c) : null)) });
    }
    this.layers.cells.replaceChildren();
    this.cells.clear();
    for (const [id, cap] of this.caps) {
      if (!this.boxes.has(id)) continue;
      const rects = Array.from({ length: cap }, () => svgEl('rect', { class: 'ms-cell' }, this.layers.cells));
      this.cells.set(id, { rects, drawn: '' });
    }
  }

  /** How many places a node shows with `count` items: its items, or its free places when it has more. */
  private shows(node: string, count: number): number {
    return Math.max(count, this.caps.get(node) ?? 0);
  }

  /**
   * The place for `count` places of a node. At each size in turn (full size first), the first side
   * where they cover nothing (no other node, no text on an edge or title, and, at `steps`, nothing
   * of what the nodes chosen before show) and no edge passes through; else the first side where
   * they cover nothing. Only when no side at a size has room is the next, smaller size tried: an
   * edge alone never makes items smaller. When no size has room, the place that covers least, at
   * the smallest size.
   */
  private choosePlace(id: string, count: number, steps: number[], chosen: { region: Box; shown: (Box | null)[] }[]): { place: Place; region: Box } {
    type Candidate = { place: Place; region: Box; cover: number };
    let least: Candidate | null = null;
    for (const scale of SCALES) {
      let free: Candidate | null = null;
      for (const side of SIDES[this.direction]) {
        const place = { side, scale };
        const region = this.region(id, place, count);
        let cover = this.covered(id, region);
        for (const other of chosen) {
          // Only nodes whose items could reach each other are compared step by step.
          if (overlap(region, other.region) === 0) continue;
          for (const k of steps) {
            const b = other.shown[k];
            if (b) cover += overlap(region, b);
          }
        }
        if (cover === 0) {
          if (this.crossings(region) === 0) return { place, region };
          free ??= { place, region, cover };
        } else if (!least || cover < least.cover || (cover === least.cover && scale < least.place.scale)) {
          least = { place, region, cover };
        }
      }
      if (free) return free;
    }
    return least as Candidate;
  }

  /** Draws the free places of each node where its items are, between two steps. */
  private drawCells(before: World, after: World, e: number): void {
    for (const [id, cells] of this.cells) {
      const from = this.placeIn(before, id);
      const to = this.placeIn(after, id);
      const along = from.side === to.side && from.scale === to.scale ? 1 : e;
      const drawn = `${from.side} ${from.scale} ${to.side} ${to.scale} ${along}`;
      if (drawn === cells.drawn) continue;
      cells.drawn = drawn;
      const cap = cells.rects.length;
      const s = from.scale + (to.scale - from.scale) * along;
      const w = this.scene.itemWidth * s;
      const h = ITEM_HEIGHT * s;
      cells.rects.forEach((rect, k) => {
        const off = (cap - 1) / 2 - k;
        const [x, y] = pointAt([this.slotAt(id, from, off), this.slotAt(id, to, off)], along);
        rect.setAttribute('x', String(x - w / 2));
        rect.setAttribute('y', String(y - h / 2));
        rect.setAttribute('width', String(w));
        rect.setAttribute('height', String(h));
        rect.setAttribute('rx', String(6 * s));
      });
    }
  }

  /**
   * How much of a box the items of a node would cover of other nodes, of the text on edges, of
   * titles and of the text under other nodes.
   */
  private covered(node: string, region: Box): number {
    let cover = 0;
    // The node's own box and text do not count: its items are beside or below them by construction.
    for (const [other, b] of this.boxes) if (other !== node) cover += overlap(region, b);
    for (const b of this.texts) cover += overlap(region, b);
    for (const [other, b] of this.notes) if (other !== node) cover += overlap(region, b);
    return cover;
  }

  /**
   * Measures, for each node, the box of every text that may show under it, with the outline the
   * text is drawn with. Measured with the overlay shown, whatever the view, so that the same script
   * always gives the same places; where the drawing cannot be measured (it is hidden), the box is
   * estimated from the number of characters.
   */
  private measureNotes(): void {
    this.notes.clear();
    const display = this.group.style.getPropertyValue('display');
    const priority = this.group.style.getPropertyPriority('display');
    this.group.style.setProperty('display', 'inline', 'important');
    try {
      for (const [id, values] of this.noteTexts()) {
        const parts = this.nodeParts.get(id);
        const node = this.boxes.get(id);
        if (!parts || !node) continue;
        const shown = parts.note.textContent;
        let box: Box | null = null;
        for (const value of values) {
          if (value === '') continue;
          parts.note.textContent = value;
          const bb = parts.note.getBBox();
          const cx = (node.x0 + node.x1) / 2;
          const measured = bb.width > 0 ? { x0: bb.x, y0: bb.y, x1: bb.x + bb.width, y1: bb.y + bb.height } : { x0: cx - value.length * 4, y0: node.y1 + 4, x1: cx + value.length * 4, y1: node.y1 + 20 };
          const outlined = { x0: measured.x0 - NOTE_OUTLINE, y0: measured.y0 - NOTE_OUTLINE, x1: measured.x1 + NOTE_OUTLINE, y1: measured.y1 + NOTE_OUTLINE };
          box = box ? union(box, outlined) : outlined;
        }
        parts.note.textContent = shown;
        if (box) this.notes.set(id, box);
      }
    } finally {
      this.group.style.setProperty('display', display, priority);
    }
  }

  /** How many of Mermaid's edges pass through a box. */
  private crossings(region: Box): number {
    let count = 0;
    for (const edge of this.lines) {
      if (!meets(region, edge.box)) continue;
      const points = edge.points;
      for (let k = 1; k < points.length; k++) {
        if (crosses(region, points[k - 1] as Point, points[k] as Point)) {
          count++;
          break;
        }
      }
    }
    return count;
  }

  /** The box the items of a node can take at a place, `n` of them at most, with their marks. */
  private region(node: string, place: Place, n: number): Box {
    const m = this.caps.get(node) || n;
    const a = this.slotAt(node, place, (m - 1) / 2);
    const b = this.slotAt(node, place, (m - 1) / 2 - (n - 1));
    const halfW = (this.pitchOf(node) * place.scale) / 2;
    const halfH = (ITEM_HEIGHT * place.scale) / 2;
    const out = MARK_OUT * place.scale;
    return {
      x0: Math.min(a[0], b[0]) - halfW - MARGIN,
      y0: Math.min(a[1], b[1]) - halfH - out - MARGIN,
      x1: Math.max(a[0], b[0]) + halfW + out + MARGIN,
      y1: Math.max(a[1], b[1]) + halfH + MARGIN,
    };
  }

  /**
   * Creates the element of every item in the order the script names them, so items that
   * overlap are stacked the same way however the picture was reached.
   */
  private createItems(): void {
    const { script } = this.scene;
    for (const d of script.items) this.itemEl(d.id);
    for (const step of script.steps) {
      for (const e of step.events) {
        if ('item' in e) this.itemEl(e.item);
        if (e.type === 'copy') this.itemEl(e.as);
      }
    }
  }

  /** Tells the overlay the viewBox the drawing has when it is not zoomed; the player gives it each time it has set it. */
  setWholeView(view: View | null): void {
    this.whole = view;
    this.views = new WeakMap();
  }

  /**
   * The view that holds the parts named by a `zoom`: the box round them with some room, made the
   * shape of the whole drawing (so the drawing keeps the height the page has made room for) and
   * kept inside it. The whole drawing when no part has a box, or when the view would be as large.
   */
  private viewOf(parts: readonly string[]): View {
    const whole = this.whole as View;
    if (parts.length === 0) return whole;
    const known = this.views.get(parts);
    if (known) return known;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const key of parts) {
      const b = this.parts.get(key)?.box;
      if (!b || ![b.x0, b.y0, b.x1, b.y1].every(Number.isFinite)) continue;
      x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
    }
    let view = whole;
    if (x0 <= x1 && y0 <= y1) {
      const [wx, wy, ww, wh] = whole;
      const room = Math.max(ZOOM_MIN_MARGIN, ZOOM_MARGIN * Math.max(x1 - x0, y1 - y0));
      let w = x1 - x0 + 2 * room;
      let h = y1 - y0 + 2 * room;
      if (w / h < ww / wh) w = (h * ww) / wh;
      else h = (w * wh) / ww;
      if (w < ww && h < wh) {
        const x = Math.max(wx, Math.min(wx + ww - w, (x0 + x1) / 2 - w / 2));
        const y = Math.max(wy, Math.min(wy + wh - h, (y0 + y1) / 2 - h / 2));
        view = [x, y, w, h];
      }
    }
    this.views.set(parts, view);
    return view;
  }

  /**
   * Sets the viewBox between the views of two steps: the size changes by the same factor at each
   * moment (so that a view that holds more of the drawing is not left behind), the centre in a line.
   */
  private moveView(from: readonly string[], to: readonly string[], u: number): void {
    if (!this.whole) return;
    const a = this.viewOf(from);
    const b = this.viewOf(to);
    // A view that does not move is written as it is, so that no rounding of a sum changes what the drawing carries.
    let v: View;
    if (a === b || u >= 1) v = b;
    else if (u <= 0) v = a;
    else {
      const w = Math.exp(Math.log(a[2]) * (1 - u) + Math.log(b[2]) * u);
      const h = (w * this.whole[3]) / this.whole[2];
      const cx = (a[0] + a[2] / 2) * (1 - u) + (b[0] + b[2] / 2) * u;
      const cy = (a[1] + a[3] / 2) * (1 - u) + (b[1] + b[3] / 2) * u;
      v = [cx - w / 2, cy - h / 2, w, h];
    }
    const written = `${v[0]} ${v[1]} ${v[2]} ${v[3]}`;
    if (this.svg.getAttribute('viewBox') !== written) this.svg.setAttribute('viewBox', written);
  }

  /** The box that holds everything the overlay may draw, in SVG coordinates. */
  extent(): Box {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x: number, y: number) => {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    };
    for (const [id, box] of this.boxes) {
      grow(box.x0, box.y0);
      grow(box.x1, box.y1 + 22);
      // The text under a node is centred under it and can be wider than it.
      const note = this.notes.get(id);
      if (note) {
        grow(note.x0 - NOTE_OUTLINE, note.y0);
        grow(note.x1 + NOTE_OUTLINE, note.y1);
      }
      const region = this.regions.get(id);
      if (region) {
        grow(region.x0, region.y0);
        grow(region.x1, region.y1);
      }
    }
    return { x0, y0, x1, y1 };
  }

  /** Every text that may show under each node: notes and the labels of bars. */
  private noteTexts(): Map<string, Set<string>> {
    const texts = this.scene.notes.texts();
    for (const b of this.scene.busy) {
      if (b.label === '') continue;
      const set = texts.get(b.node) ?? new Set<string>();
      set.add(b.label);
      texts.set(b.node, set);
    }
    return texts;
  }

  setVisible(visible: boolean): void {
    this.group.style.display = visible ? '' : 'none';
    if (!visible) {
      this.setHighlight('');
      this.mark(null, 1, 1);
      this.dim(undefined, 1);
      this.moveView(WHOLE, WHOLE, 1);
    }
  }

  /** Takes the overlay out of the drawing, and the marks off Mermaid's elements: the drawing is as Mermaid drew it. */
  dropOutlines(): void {
    for (const g of this.outlines.values()) g.remove();
    this.outlines.clear();
    this.outlineHeads.clear();
    this.shownOutlines = new Map();
    this.litFor = null;
  }

  remove(): void {
    this.mark(null, 1, 1);
    this.dim(undefined, 1);
    this.moveView(WHOLE, WHOLE, 1);
    this.group.remove();
  }

  /** Where the items of a node wait when it has `count` of them. */
  private placeFor(node: string, count: number): Place {
    const byCount = this.places.get(node);
    const place = byCount?.get(this.shows(node, count));
    if (place) return place;
    // A number the node never shows: the place of the most it shows.
    let most = 0;
    for (const c of byCount?.keys() ?? []) most = Math.max(most, c);
    return byCount?.get(most) ?? { side: SIDES[this.direction][0] as Side, scale: 1 };
  }

  /** Where the items of a node wait in a world. */
  private placeIn(world: World, node: string): Place {
    return this.placeFor(node, world.queues.get(node)?.length ?? 0);
  }

  private pitchOf(node: string): number {
    return this.pitches.get(node) ?? this.scene.itemWidth;
  }

  /**
   * Where the item at `index` of `count` waits on a node, at the node's place. Index 0 is the front
   * of the queue: in a row, the end the diagram flows to (the left in a right-to-left diagram); in
   * a column, the bottom in a top-down diagram and the top in a bottom-up one. With `@cap`, the
   * places are those of the cap, and items past it line up behind the last.
   */
  private slot(node: string, index: number, count: number): Point {
    const m = this.caps.get(node) || count;
    return this.slotAt(node, this.placeFor(node, count), (m - 1) / 2 - index);
  }

  /** The centre of the item `off` places ahead of the middle of a node's row or column. */
  private slotAt(node: string, place: Place, off: number): Point {
    const box = (this.rests.get(node) ?? this.boxes.get(node)) as Box;
    const [cx, cy] = centre(box);
    const w = this.pitchOf(node) * place.scale;
    const h = ITEM_HEIGHT * place.scale;
    const along = this.direction === 'RL' ? -1 : 1;
    const down = this.direction === 'BT' ? -1 : 1;
    const row = (y: number): Point => [cx + along * off * (w + SPACE * place.scale), y];
    const column = (x: number): Point => [x, cy + down * off * (h + SPACE * place.scale)];
    switch (place.side) {
      case 'top': return row(box.y0 - h / 2 - GAP_ROW);
      case 'bottom': return row(box.y1 + NOTE_ROOM + h / 2);
      case 'right': return column(box.x1 + w / 2 + GAP_COLUMN);
      // A tag's mark sticks out on its right, so on the left the column keeps the gap from the mark.
      case 'left': return column(box.x0 - w / 2 - GAP_COLUMN - MARK_OUT * place.scale);
    }
  }

  private itemPos(world: World, id: string): Point {
    const s = world.items.get(id) as ItemState;
    const q = world.queues.get(s.node) ?? [];
    return this.slot(s.node, q.indexOf(id), q.length);
  }

  private path(a: string, b: string): Point[] {
    const ride = this.rides?.messages.get(b);
    if (!this.rides || !ride) return pathBetween(this.edges, this.boxes, a, b);
    // Down the life line of the sender to where the message starts, then along the message.
    const along = ride.points();
    const here = this.rides.messages.get(a)?.rest ?? this.restOfParticipant(a);
    const live = this.rides.lives.get(ride.from) ?? (along[0] as Point)[0];
    const start: Point = [live, (along[0] as Point)[1]];
    return [here, start, ...along];
  }

  /** The point of a participant an item leaves from: the life line, just under the box. */
  private restOfParticipant(node: string): Point {
    const box = this.boxes.get(node) as Box;
    return [this.rides?.lives.get(node) ?? centre(box)[0], box.y1];
  }

  /** What is lit and drawn for an item that goes to `b`: the message itself when it rides one. */
  private way(a: string, b: string): Point[] {
    return this.rides?.messages.get(b)?.points() ?? this.path(a, b);
  }

  /**
   * The way an item travels from `p0` on node `a` (on `side` of it) to `p1` on node `b`, keeping
   * its height. With `via` it goes to that node and turns back; `touchAt` is when it reaches it.
   */
  private route(a: string, b: string, via: string | null, p0: Point, p1: Point, side: Side): { points: Point[]; touchAt: number } {
    const sub = (p: Point, q: Point): Point => [p[0] - q[0], p[1] - q[1]];
    if (via) {
      const go = this.path(a, via);
      const o0 = sub(p0, go[0] as Point);
      // Beside a node, an item keeps its distance across; above or below it, its height.
      const turn: Point = side === 'left' || side === 'right' ? [o0[0], 0] : [0, o0[1]];
      const out = shift(go, o0, turn);
      const back = b === a ? shift(go.slice().reverse(), turn, sub(p1, go[0] as Point)).slice(1) : [p1];
      const points = out.concat(back);
      return { points, touchAt: lengthOf(out) / (lengthOf(points) || 1) };
    }
    if (a === b) return { points: [p0, p1], touchAt: 1 };
    const path = this.path(a, b);
    return { points: shift(path, sub(p0, path[0] as Point), sub(p1, path[path.length - 1] as Point)), touchAt: 1 };
  }

  private take(kind: PoolKind): SVGElement {
    const pool = this.pools[kind];
    if (this.used[kind] >= pool.length) {
      if (kind === 'line') pool.push(svgEl('path', { class: 'ms-line-on' }, this.layers.links));
      else if (kind === 'arrow') pool.push(svgEl('polygon', { class: 'ms-arrow', points: '0,0 -11,-5.5 -11,5.5' }, this.layers.links));
      else if (kind === 'alt') pool.push(svgEl('path', { class: 'ms-line-alt' }, this.layers.links));
      else {
        const x = svgEl('text', { class: 'ms-x', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, this.layers.flags);
        x.textContent = '×';
        pool.push(x);
      }
    }
    const el = pool[this.used[kind]++] as SVGElement;
    show(el, true);
    return el;
  }

  private putX(p: Point, bad: boolean): void {
    const x = this.take('x');
    x.setAttribute('x', String(p[0]));
    x.setAttribute('y', String(p[1]));
    x.classList.toggle('ms-bad', bad);
  }

  private itemEl(id: string): ItemParts {
    const found = this.itemParts.get(id);
    if (found) return found;
    const g = svgEl('g', { class: 'ms-item', 'data-ms-item': id, display: 'none' }, this.layers.items);
    const rect = svgEl('rect', { y: -ITEM_HEIGHT / 2, height: ITEM_HEIGHT, rx: 6 }, g);
    const label = svgEl('text', { class: 'ms-label', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
    const mark = svgEl('g', { class: 'ms-mark', display: 'none' }, g);
    svgEl('circle', { r: 8 }, mark);
    const markText = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, mark);
    const parts = { g, rect, label, mark, markText };
    this.itemParts.set(id, parts);
    return parts;
  }

  /**
   * A copy of an arrowhead in an item's tone. `flip` points it the other way, for travel against
   * the edge. `null` when the arrowhead is not in the drawing (the edge then keeps its own). Where
   * the ends of edges are notation, a mark keeps its shape and size: a hollow one (an inheritance
   * triangle, the circle of "zero or more") stays hollow, with only its lines and the parts filled in
   * the colour of its lines in the tone, and one sized by the edge's line (`width`) keeps the size it
   * was drawn at, rather than growing with the lit edge's thicker line.
   */
  private toneMarker(id: string | null, tone: number, flip = false, width = 1): string | null {
    if (!id) return 'none';
    const notation = this.scene.map.notation;
    const key = `${id}-ms${tone}${flip ? 'r' : ''}${notation ? `-w${width}` : ''}`;
    const known = this.tonedMarkers.get(key);
    if (known !== undefined) return known;
    // Only an arrowhead Mermaid defined itself, never one inside a label.
    const source = ownElements<SVGMarkerElement>(this.svg, 'marker').find((m) => m.id === id);
    if (!source) {
      // The drawing does not change, so it is not looked for again on the next picture.
      this.tonedMarkers.set(key, null);
      return null;
    }
    const copy = source.cloneNode(true) as SVGMarkerElement;
    copy.id = key;
    if (flip) copy.setAttribute('orient', 'auto-start-reverse');
    const vb = (copy.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const K = 1.4;
    if (notation) {
      if (copy.getAttribute('markerUnits') !== 'userSpaceOnUse') {
        copy.setAttribute('markerUnits', 'userSpaceOnUse');
        copy.setAttribute('markerWidth', String((Number(copy.getAttribute('markerWidth')) || 3) * width));
        copy.setAttribute('markerHeight', String((Number(copy.getAttribute('markerHeight')) || 3) * width));
      }
    } else if (vb.length === 4 && vb.every(Number.isFinite)) {
      const refX = Number(copy.getAttribute('refX')) || 0;
      const tip = /End/.test(id) ? (vb[0] as number) + (vb[2] as number) : (vb[0] as number);
      copy.setAttribute('refX', String(tip - (tip - refX) / K));
      copy.setAttribute('markerWidth', String((Number(copy.getAttribute('markerWidth')) || 8) * K));
      copy.setAttribute('markerHeight', String((Number(copy.getAttribute('markerHeight')) || 8) * K));
    }
    const originals = Array.from(source.querySelectorAll<SVGElement>('*'));
    Array.from(copy.querySelectorAll<SVGElement>('*')).forEach((child, k) => {
      const original = originals[k];
      const style = original ? getComputedStyle(original) : null;
      const solid = !notation || !style || style.fill === style.stroke || style.stroke === 'none';
      if (solid) child.style.setProperty('fill', toneVar(tone), 'important');
      child.style.setProperty('stroke', toneVar(tone), 'important');
    });
    this.defs.appendChild(copy);
    const url = `url(#${CSS.escape(key)})`;
    this.tonedMarkers.set(key, url);
    return url;
  }

  /**
   * A copy of an arrowhead for the outline of a lit line, the same size and in the same place on the line as the
   * original: `width` is the line's width, which sizes a head whose units are the line's width, and the outline's
   * lines are thicker, so a head sized by them would grow and its tip would move. With a `tone`, it is painted in the tone
   * (a shape that is not filled or not outlined stays so); with `null`, in the colour of the surface and reaching
   * `HEAD_HALO` beyond the head, to be drawn under the outline's line and cover the original head, as the outline's own
   * halo covers the original line. `null` when the arrowhead is not in the drawing.
   */
  private outlineMarker(id: string, width: number, scale: number, tone: number | null): string | null {
    const key = `${id}-ms${tone ?? 'halo'}-o${width}${tone === null ? `-s${scale}` : ''}`;
    const known = this.tonedMarkers.get(key);
    if (known !== undefined) return known;
    const source = ownElements<SVGMarkerElement>(this.svg, 'marker').find((m) => m.id === id);
    if (!source) {
      this.tonedMarkers.set(key, null);
      return null;
    }
    const copy = source.cloneNode(true) as SVGMarkerElement;
    copy.id = key;
    const mw = Number(copy.getAttribute('markerWidth') ?? 3);
    const mh = Number(copy.getAttribute('markerHeight') ?? 3);
    // How many of the line's units a unit of the head's shapes is.
    let unit = 1;
    if (copy.getAttribute('markerUnits') !== 'userSpaceOnUse') {
      // Sized by the line's width: the same size at the line's width, whatever the width of the line this is drawn on.
      copy.setAttribute('markerUnits', 'userSpaceOnUse');
      if (!copy.hasAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${mw} ${mh}`);
      copy.setAttribute('markerWidth', String(mw * width));
      copy.setAttribute('markerHeight', String(mh * width));
      unit = width;
    }
    const vb = (copy.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every(Number.isFinite) && (vb[2] as number) > 0 && (vb[3] as number) > 0) {
      unit *= Math.min(Number(copy.getAttribute('markerWidth') ?? mw) / (vb[2] as number), Number(copy.getAttribute('markerHeight') ?? mh) / (vb[3] as number)) / (unit === width && width !== 1 ? width : 1) * (unit === width && width !== 1 ? 1 : 1);
    }
    const margin = HEAD_HALO / scale / unit;
    const originals = Array.from(source.querySelectorAll<SVGElement>('*'));
    Array.from(copy.querySelectorAll<SVGElement>('*')).forEach((child, k) => {
      const original = originals[k];
      const style = original ? getComputedStyle(original) : null;
      const filled = !style || style.fill !== 'none';
      const lineWidth = style ? parseFloat(style.strokeWidth) || 0 : 0;
      const outlined = !style || (style.stroke !== 'none' && lineWidth > 0);
      const paint = tone === null ? 'var(--ms-surface)' : toneVar(tone);
      child.style.setProperty('fill', filled ? paint : 'none', 'important');
      if (tone === null) {
        child.style.setProperty('stroke', paint, 'important');
        child.style.setProperty('stroke-width', String((outlined ? lineWidth : 0) + 2 * margin), 'important');
        child.style.setProperty('stroke-linejoin', 'round', 'important');
      } else {
        child.style.setProperty('stroke', outlined ? paint : 'none', 'important');
      }
    });
    this.defs.appendChild(copy);
    const url = `url(#${CSS.escape(key)})`;
    this.tonedMarkers.set(key, url);
    return url;
  }

  /**
   * Gives the copies of a line in a lit part's outline the arrowheads the line has, when the tone changes: the
   * one round the line covers the line's own head, the one in the tone shows in its place.
   */
  private toneHeads(key: string, tone: number): void {
    for (const h of this.outlineHeads.get(key) ?? []) {
      if (h.tone === tone) continue;
      h.tone = tone;
      for (const [el, paint] of [[h.halo, null], [h.trace, tone]] as const) {
        for (const [property, id] of [['marker-start', h.start], ['marker-end', h.end]] as const) {
          el.style.setProperty(property, (id ? this.outlineMarker(id, h.width, h.scale, paint) : null) ?? 'none');
        }
      }
    }
  }

  /** How a node is painted while lit in a tone: from its own colours, so its label stays readable. */
  private paintOf(node: string, tone: number): { stroke: string; fill: string | null } {
    const key = `${tone} ${node}`;
    let paint = this.paints.get(key);
    if (!paint) {
      paint = litPaint(this.scene.colors.nodes.get(node), tone, this.scene.colors.dark);
      this.paints.set(key, paint);
    }
    return paint;
  }

  private setHighlight(css: string): void {
    if (css === this.styleText) return;
    this.styleText = css;
    this.style.textContent = css;
  }

  /** Draws the picture for step `step` (0 is before the first step) at progress `t`. */
  draw(step: number, t: number, overview: number | null = null): void {
    const { worlds, plans, script } = this.scene;
    const plan = step > 0 ? plans[step - 1] ?? null : null;
    const before = worlds[Math.max(0, step - 1)] as World;
    const after = worlds[step] as World;
    const arrived = t >= ARRIVE;
    const depart = plan ? plan.depart : DEPART;
    const e = ease(clamp01((t - depart) / (ARRIVE - depart)));
    const decided = t >= depart;
    for (const k of Object.keys(this.used) as PoolKind[]) {
      for (const el of this.pools[k]) show(el, false);
      this.used[k] = 0;
    }

    // The moment an item reaches the node it turns back at: marks and changes show from then.
    const touched = new Map<string, boolean>();
    if (plan) {
      for (const m of plan.moves) {
        if (!m.via) continue;
        const was = before.items.has(m.item);
        const p0 = was ? this.itemPos(before, m.item) : this.slot(m.from, 0, 1);
        const side = (was ? this.placeIn(before, m.from) : this.placeFor(m.from, 1)).side;
        const touchAt = this.route(m.from, m.to, m.via, p0, this.itemPos(after, m.item), side).touchAt;
        touched.set(m.via, e >= touchAt - 0.02);
      }
    }

    const rules: string[] = [];
    const tone = plan ? plan.tone : 1;
    const active = new Set(plan ? plan.active : []);
    // The overview shows the whole diagram; the other views hide what the script hides at this point.
    const shownAt = overview === null && this.hides ? this.shownAt(before, after, t) : null;
    const shows = (key: string): boolean => shownAt === null || shownAt(key) !== 'hidden';
    for (const [id, parts] of this.nodeParts) {
      const node = this.scene.map.nodes.get(id);
      const { shapes, outlines } = this.scene.map.paint;
      if (node?.element.id && shapes.length > 0 && active.has(id)) {
        const n = `${this.scope} #${CSS.escape(node.element.id)}`;
        const paint = this.paintOf(id, tone);
        rules.push(`${shapes.map((s) => `${n} ${s}`).join(', ')} { stroke: ${paint.stroke} !important; stroke-width: 2.5px !important;${paint.fill === null ? '' : ` fill: ${paint.fill} !important;`} }`);
        if (outlines.length > 0) rules.push(`${outlines.map((s) => `${n} ${s}`).join(', ')} { stroke: ${paint.stroke} !important; stroke-width: 2.5px !important; }`);
      }
      const bar = step > 0 ? this.bars.get(id)?.find((b) => step >= b.start && step < b.start + b.count) : undefined;
      const working = !!bar && !(step === bar.start + bar.count - 1 && t >= 1);
      // What is drawn on a part goes with it.
      const drawn = shows(id);
      // Only what changes is written: a frame costs no work for each node it does not change.
      show(parts.track, working && drawn);
      show(parts.fill, working && drawn);
      setAttr(parts.fill, 'style', `--ms-tone: ${toneVar(tone)}`);
      if (bar && working) {
        const full = Number(parts.track.getAttribute('width'));
        setAttr(parts.fill, 'width', String(full * clamp01((step - bar.start + Math.min(1, t / ARRIVE)) / bar.count)));
      }
      const label = working && bar?.label ? bar.label : this.scene.notes.at(id, arrived ? step : Math.max(0, step - 1)) ?? '';
      setText(parts.note, drawn ? label : '');
      setAttr(parts.note, 'class', working && bar?.label ? 'ms-note ms-working' : 'ms-note');
      setAttr(parts.note, 'style', `--ms-tone: ${toneVar(tone)}`);
      const flag = plan?.flags.get(id);
      show(parts.flag, drawn && !!flag && (touched.has(id) ? touched.get(id) === true : arrived));
      if (flag) {
        setAttr(parts.flag, 'class', `ms-flag ms-${flag}`);
        setText(parts.flagText, MARK_TEXT[flag]);
      }
    }

    if (plan) {
      for (const m of plan.moves) {
        if (m.copy) continue;
        const itemTone = (after.items.get(m.item) ?? before.items.get(m.item))?.tone ?? 1;
        const target = m.via ?? m.to;
        const consider = m.not.length > 0 && !decided;
        const rides = this.rides?.messages.has(target) === true;
        // The message an item rides is lit as a part, by its own outline: only the paths not taken are drawn here.
        const lit = (rides && !consider) || this.lightEdge(rules, m.from, target, itemTone, consider ? 'consider' : 'on', !m.via);
        if (!lit) {
          const way = this.way(m.from, target);
          if (consider) {
            const el = this.take('alt');
            el.setAttribute('d', pathData(way));
            el.setAttribute('style', `--ms-tone: ${toneVar(itemTone)}`);
            el.classList.add('ms-consider');
          } else {
            const el = this.take('line');
            el.setAttribute('d', pathData(way));
            el.setAttribute('style', `--ms-tone: ${toneVar(itemTone)}`);
            if (!m.via) {
              const head = this.take('arrow');
              head.setAttribute('style', `--ms-tone: ${toneVar(itemTone)}`);
              head.setAttribute('transform', arrowTransform(way));
            }
          }
        }
        this.drawUntaken(rules, m, itemTone, decided);
      }
    }
    const fadeIn = clamp01(t / FADE_IN);
    const fadeOut = 1 - clamp01((t - FADE_OUT[0]) / (FADE_OUT[1] - FADE_OUT[0]));
    // The marks change only where a fade begins or ends: between, a frame changes how far it has gone.
    const phase = `${t <= 0 ? 0 : t >= FADE_IN ? 2 : 1}${t <= FADE_OUT[0] ? 0 : t >= FADE_OUT[1] ? 2 : 1}`;
    if (this.hides) this.mark(shownAt, fadeIn, fadeOut, shownAt ? { before, after, phase } : null);
    this.dim(overview === null && plan?.spotlit ? plan : undefined, 1 - (1 - DIMMED_OPACITY) * fadeIn);
    this.setHighlight(rules.join('\n'));
    // A part hidden at this point is not outlined; one that fades in or out is, as much as it is drawn.
    this.lightParts(plan ? this.litWith(plan) : NONE_LIT, tone, (key) => (shownAt === null ? 'shown' : shownAt(key)), { before, after, phase: shownAt === null ? 'all' : phase });

    this.drawCells(before, after, e);
    if (this.hides) for (const [id, cells] of this.cells) for (const r of cells.rects) show(r, shows(id));
    for (const parts of this.itemParts.values()) show(parts.g, false);
    const ids = new Set([...before.items.keys(), ...after.items.keys()]);
    for (const id of ids) {
      const was = before.items.get(id);
      const now = after.items.get(id);
      const touch = plan?.touches.get(id);
      let pos: Point;
      let opacity = 1;
      let look: ItemState;
      // On its way, an item grows or shrinks from its size before the step to its size after it.
      let scale = now ? this.placeIn(after, now.node).scale : this.placeIn(before, (was as ItemState).node).scale;
      if (now) {
        const p1 = this.itemPos(after, id);
        const via = touch?.via ?? null;
        if (was) {
          const p0 = this.itemPos(before, id);
          const from = this.placeIn(before, was.node);
          scale = from.scale + (scale - from.scale) * e;
          pos = was.node !== now.node || via
            ? pointAt(this.route(was.node, now.node, via, p0, p1, from.side).points, e)
            : [p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e];
          look = (via ? touched.get(via) === true : arrived) ? now : was;
        } else {
          look = via && touched.get(via) !== true ? declaredLook(script, id) : now;
          const copyOf = touch?.copyOf ? before.items.get(touch.copyOf) : undefined;
          if (touch?.copyOf && copyOf) {
            // A copy put on a message the original's participant sends goes along that message.
            const along = this.rides?.messages.has(now.node) === true;
            pos = pointAt(along ? this.route(copyOf.node, now.node, null, this.itemPos(before, touch.copyOf), p1, this.placeFor(copyOf.node, 1).side).points : [this.itemPos(before, touch.copyOf), p1], e);
            opacity = clamp01(t / 0.08);
          } else if (touch?.spawnAt && (touch.spawnAt !== now.node || via)) {
            pos = pointAt(this.route(touch.spawnAt, now.node, via, this.slot(touch.spawnAt, 0, 1), p1, this.placeFor(touch.spawnAt, 1).side).points, e);
            opacity = clamp01(t / 0.08);
          } else {
            pos = p1;
            opacity = clamp01((t - DEPART) / 0.2);
          }
        }
      } else {
        const gone = was as ItemState;
        pos = this.itemPos(before, id);
        look = gone;
        opacity = 1 - clamp01((t - 0.5) / 0.25);
        if (touch?.drop && t >= 0.5) this.putX(pos, true);
      }
      const parts = this.itemEl(id);
      const w = look.width ?? this.scene.itemWidth;
      show(parts.g, opacity > 0);
      parts.g.setAttribute('style', `--ms-tone: ${toneVar(look.tone)}`);
      parts.g.setAttribute('opacity', String(opacity));
      parts.g.setAttribute('transform', `translate(${pos[0].toFixed(1)},${pos[1].toFixed(1)})${scale === 1 ? '' : ` scale(${scale.toFixed(3)})`}`);
      parts.rect.setAttribute('x', String(-w / 2));
      parts.rect.setAttribute('width', String(w));
      parts.label.textContent = look.label;
      show(parts.mark, look.mark !== null && opacity > 0);
      if (look.mark !== null) {
        parts.mark.setAttribute('class', `ms-mark ms-${look.mark}`);
        parts.mark.setAttribute('transform', `translate(${w / 2 - 1},${-ITEM_HEIGHT / 2 + 1})`);
        parts.markText.textContent = MARK_TEXT[look.mark];
      }
    }

    this.layers.badges.replaceChildren();
    if (overview !== null) this.drawBadges(overview);
    // The view moves to where the step's `zoom` says during the first part of the step; the overview shows the whole diagram.
    if (overview !== null) this.moveView(WHOLE, WHOLE, 1);
    else this.moveView(before.zoom, after.zoom, ease(clamp01(t / ZOOM_DONE)));
  }

  /** The parts lit during a step: those it takes part in, and the frames and bars round the messages items ride in it. */
  private litWith(plan: StepPlan): readonly string[] {
    if (!this.rides) return plan.active;
    let keys = this.litKeys.get(plan);
    if (!keys) {
      const extra = plan.moves.flatMap((m) => this.rides?.messages.get(m.via ?? m.to)?.extras() ?? []);
      keys = extra.length === 0 ? plan.active : [...new Set([...plan.active, ...extra])];
      this.litKeys.set(plan, keys);
    }
    return keys;
  }

  /**
   * How each part is drawn at progress `t` of the step from `before` to `after`: shown, hidden, or
   * fading in (shown at this step) or out (hidden at it). Asked once for each part in a picture.
   */
  private shownAt(before: World, after: World, t: number): (key: string) => Shown {
    const known = new Map<string, Shown>();
    return (key) => {
      let s = known.get(key);
      if (s !== undefined) return s;
      const was = isDrawn(before, this.structure, key);
      const now = isDrawn(after, this.structure, key);
      if (was === now) s = now ? 'shown' : 'hidden';
      else if (now) s = t <= 0 ? 'hidden' : t >= FADE_IN ? 'shown' : 'in';
      else s = t >= FADE_OUT[1] ? 'hidden' : t <= FADE_OUT[0] ? 'shown' : 'out';
      known.set(key, s);
      return s;
    };
  }

  /**
   * Marks the elements of the parts (and of the lines between them) that are not drawn, or that
   * fade, and takes the marks off the others; with `null`, off all of them. Only the elements whose
   * marks change are touched, and what is drawn on a frame changes the drawing only where it must.
   * The marks are worked out again only when `at`, the steps and the point of the step they are for,
   * changes: a frame between costs as many steps as there are parts only at the start and the end of
   * a fade. A hidden element and everything in it is `visibility: hidden`: it is neither seen, nor
   * read out, nor reached with Tab.
   */
  private mark(shownAt: ((key: string) => Shown) | null, fadeIn: number, fadeOut: number, at: { before: World; after: World; phase: string } | null = null): void {
    const was = this.markedAt;
    if (at && was && at.before === was.before && at.after === was.after && at.phase === was.phase) {
      if (this.fading) this.setFades(fadeIn, fadeOut);
      return;
    }
    this.markedAt = at;
    const wanted = new Map<Element, Shown>();
    if (shownAt !== null) {
      const want = (elements: Element[], how: Shown) => {
        if (how === 'shown') return;
        for (const el of elements) wanted.set(el, worse(wanted.get(el) ?? 'shown', how));
      };
      for (const p of this.parts.values()) want(p.with, shownAt(p.key));
      for (const l of this.scene.map.links) want(l.with, worse(shownAt(l.from), shownAt(l.to)));
    }
    for (const [el, m] of this.marked) {
      if (wanted.has(el)) continue;
      put(el, HIDDEN, m.hidden);
      put(el, FADE, m.fade);
      this.marked.delete(el);
    }
    let fading = false;
    for (const [el, how] of wanted) {
      fading ||= how !== 'hidden';
      const m = this.marked.get(el);
      if (m?.shown === how) continue;
      if (m) m.shown = how;
      else this.marked.set(el, { shown: how, hidden: el.getAttribute(HIDDEN), fade: el.getAttribute(FADE) });
      put(el, HIDDEN, how === 'hidden' ? this.hideMark : null);
      put(el, FADE, how === 'hidden' ? null : `${this.hideMark}-${how}`);
    }
    if (wanted.size > 0) this.makeHideStyles();
    this.fading = fading;
    if (fading) this.setFades(fadeIn, fadeOut);
  }

  /**
   * Dims every part a step with a `spotlight` does not light: the parts and the lines between them,
   * to `opacity`, which falls as the step begins. A line stays as it is while either end is lit.
   * An element is left alone when it holds a lit one (it would dim that too) or sits in one that is
   * dimmed already (it would be dimmed twice). With no plan (or none that spotlights), nothing is dimmed.
   * The elements are chosen once for a step: a frame of it writes only the opacity.
   */
  private dim(plan: StepPlan | undefined, opacity: number): void {
    if ((plan ?? null) !== this.dimmedFor) {
      this.dimmedFor = plan ?? null;
      const wanted = new Set<Element>();
      if (plan) {
        const lit = new Set(this.litWith(plan));
        const litEls = [...lit].flatMap((k) => {
          const p = this.parts.get(k);
          return p ? [p.element, ...p.with] : [];
        });
        // The elements that hold a lit one: each lit element's ancestors, gathered once (a pair-by-pair search grows with the square of the parts).
        const holders = new Set<Element>();
        for (const l of litEls) for (let up = l.parentElement; up && !holders.has(up); up = up.parentElement) holders.add(up);
        const holdsLit = (el: Element): boolean => holders.has(el);
        for (const p of this.parts.values()) if (!lit.has(p.key)) for (const el of p.with) if (!holdsLit(el)) wanted.add(el);
        for (const l of this.scene.map.links) if (!lit.has(l.from) && !lit.has(l.to)) for (const el of l.with) if (!holdsLit(el)) wanted.add(el);
        for (const el of [...wanted]) for (let up = el.parentElement; up; up = up.parentElement) if (wanted.has(up)) { wanted.delete(el); break; }
      }
      for (const el of this.dimmed) if (!wanted.has(el)) el.removeAttribute(DIM);
      for (const el of wanted) el.setAttribute(DIM, this.hideMark);
      this.dimmed = wanted;
    }
    if (this.dimmed.size > 0 && !this.dimStyle) {
      this.dimStyle = svgEl('style', {});
      this.group.insertBefore(this.dimStyle, this.group.firstChild);
      this.dimOpacity = '';
    }
    const written = opacity.toFixed(3);
    if (this.dimStyle && written !== this.dimOpacity) {
      this.dimOpacity = written;
      this.dimStyle.textContent = dimCss(this.scope, this.hideMark, written);
    }
  }

  /** Adds the rules that hide and fade, the first time something is hidden or fades. */
  private makeHideStyles(): void {
    if (this.hideStyle) return;
    this.hideStyle = svgEl('style', {});
    this.hideStyle.textContent = hideCss(this.scope, this.hideMark);
    this.group.insertBefore(this.hideStyle, this.style);
    this.fadeStyle = svgEl('style', {});
    this.fadeStyle.textContent = fadeCss(this.scope, this.hideMark, this.fades);
    this.group.insertBefore(this.fadeStyle, this.style);
  }

  /** Writes how far the elements fading in and out have gone, when it changes. */
  private setFades(fadeIn: number, fadeOut: number): void {
    const fades: [string, string] = [fadeIn.toFixed(3), fadeOut.toFixed(3)];
    if (fades[0] === this.fades[0] && fades[1] === this.fades[1]) return;
    this.fades = fades;
    if (this.fadeStyle) this.fadeStyle.textContent = fadeCss(this.scope, this.hideMark, fades);
  }

  /**
   * Outlines the lit parts that are not nodes of the kinds of nodes and edges (those are lit by
   * restyling their own shapes): a copy of each of their shapes, in the tone over a line in the
   * colour of the surface, drawn in the overlay, so that a fill that shows a value keeps its colour.
   * Each is drawn as its part is (`drawnAs`): not at all while it is hidden, and fading with it by the
   * same rules, so a frame of a fade writes nothing to the outlines.
   */
  private lightParts(keys: readonly string[], tone: number, drawnAs: (key: string) => Shown, at: { before: World; after: World; phase: string }): void {
    // The same parts in the same tone at the same point of the same step as on the last frame: nothing to change.
    const last = this.litFor;
    if (!this.waitsForLayout && last && last.keys === keys && last.tone === tone && last.before === at.before && last.after === at.after && last.phase === at.phase) return;
    const drawn = new Map<string, Shown>();
    for (const key of keys) {
      const how = drawnAs(key);
      if (how !== 'hidden') drawn.set(key, how);
    }
    const lit = [...drawn.keys()].map((key) => this.parts.get(key)).filter((p): p is Part => p !== undefined && p.outline.length > 0);
    const missing = lit.filter((p) => !this.outlines.has(p.key));
    if (missing.length > 0) {
      // A drawing that is not laid out (inside a hidden element) has no positions to copy: the
      // outlines are made once it is shown, when the player draws again.
      const box = this.svg.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) {
        for (const key of this.shownOutlines.keys()) show(this.outlines.get(key) as SVGGElement, false);
        this.shownOutlines = new Map();
        this.litFor = null;
        this.waitsForLayout = true;
        return;
      }
      this.makeOutlines(missing);
    }
    this.waitsForLayout = false;
    // Only the outlines that come, go, or change their tone or whether they fade are written.
    const style = `--ms-tone: ${toneVar(tone)}`;
    const shown = new Map<string, { style: string; fade: string | null }>();
    for (const part of lit) {
      const how = drawn.get(part.key);
      shown.set(part.key, { style, fade: how === 'in' || how === 'out' ? `${this.hideMark}-${how}` : null });
    }
    for (const key of this.shownOutlines.keys()) if (!shown.has(key)) show(this.outlines.get(key) as SVGGElement, false);
    for (const [key, now] of shown) {
      const g = this.outlines.get(key) as SVGGElement;
      const was = this.shownOutlines.get(key);
      if (was === undefined) show(g, true);
      if (was?.style !== now.style) g.setAttribute('style', now.style);
      this.toneHeads(key, tone);
      if ((was?.fade ?? null) !== now.fade) {
        if (now.fade !== null) this.makeHideStyles();
        put(g, FADE, now.fade);
      }
    }
    this.shownOutlines = shown;
    this.litFor = { keys, tone, ...at };
  }



  /**
   * Makes the outlines of parts lit for the first time. Where each shape is on screen is read for
   * all of them first, and the copies are added after: reading after adding would lay the drawing
   * out again for each part.
   */
  private makeOutlines(parts: Part[]): void {
    const root = this.svg.getScreenCTM()?.inverse() ?? null;
    const placed = parts.map((part) => ({ part, shapes: part.outline.map((shape) => ({ shape, ctm: shape.getScreenCTM(), band: bandOf(shape), heads: headsOf(shape) })) }));
    if (!this.lights) {
      this.lights = svgEl('g', {});
      this.group.insertBefore(this.lights, this.layers.links);
    }
    for (const { part, shapes } of placed) this.outlines.set(part.key, this.outlineOf(part, shapes, root));
  }

  /** The outline of a part, from where its shapes are on screen. */
  private outlineOf(part: Part, shapes: { shape: SVGGraphicsElement; ctm: DOMMatrix | null; band: number | null; heads: Heads | null }[], root: DOMMatrix | null): SVGGElement {
    const g = svgEl('g', { class: 'ms-outline', 'data-ms-outline': part.key }, this.lights as SVGGElement);
    const heads: OutlineHeads[] = [];
    this.outlineHeads.set(part.key, heads);
    for (const { shape, ctm, band, heads: ends } of shapes) {
      const geometry = GEOMETRY[shape.localName];
      if (!geometry || !root || !ctm) {
        // A shape that cannot be copied (a group): a rounded box around the part.
        const b = part.box;
        for (const [cls, w] of [['ms-halo', HALO], ['ms-trace', TRACE]] as const) {
          svgEl('rect', { class: cls, x: b.x0 - 3, y: b.y0 - 3, width: b.x1 - b.x0 + 6, height: b.y1 - b.y0 + 6, rx: 4, style: `stroke-width: ${w}px` }, g);
        }
        continue;
      }
      const m = root.multiply(ctm);
      const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
      const transform = `matrix(${[m.a, m.b, m.c, m.d, m.e, m.f].join(' ')})`;
      const d = shape.getAttribute('d');
      if (band !== null && band * scale >= BAND && d !== null) {
        // A band: the line drawn wider than it, with the band itself masked out, leaves its two edges.
        for (const [cls, w] of [['ms-halo', HALO], ['ms-trace', TRACE]] as const) {
          // With the overlay's own random mark: another copy of the library on the page numbers its masks too.
          const id = `ms-band-${this.hideMark}-${++bands}`;
          const mask = svgEl('mask', { id, maskUnits: 'userSpaceOnUse', x: -1e6, y: -1e6, width: 2e6, height: 2e6 }, g);
          svgEl('rect', { x: -1e6, y: -1e6, width: 2e6, height: 2e6, fill: 'white' }, mask);
          svgEl('path', { d, fill: 'none', stroke: 'black', 'stroke-width': band - w / scale }, mask);
          svgEl('path', { class: cls, d, transform, mask: `url(#${id})`, style: `stroke-width: ${band + w / scale}px` }, g);
        }
        continue;
      }
      const copies = [['ms-halo', HALO], ['ms-trace', TRACE]].map(([cls, w]) => {
        const copy = svgEl(shape.localName as keyof SVGElementTagNameMap, { class: cls as string, transform, style: `stroke-width: ${(w as number) / scale}px` }, g);
        for (const name of geometry) {
          const value = shape.getAttribute(name);
          if (value !== null) copy.setAttribute(name, value);
        }
        return copy;
      });
      // The line's own arrowheads stay under the outline, which would be drawn over them: the outline has its own.
      if (ends) heads.push({ halo: copies[0] as SVGElement, trace: copies[1] as SVGElement, ...ends, scale, tone: null });
    }
    if (part.clear && part.clear.length > 0) this.clearOutline(g, part, part.clear);
    return g;
  }

  /** Leaves round areas of an outline undrawn (the number of a message), with a mask of numbers only. */
  private clearOutline(g: SVGGElement, part: Part, areas: Box[]): void {
    const id = `ms-clear-${this.hideMark}-${++this.clears}`;
    const b = [part.box, ...areas].reduce((u, a) => ({ x0: Math.min(u.x0, a.x0), y0: Math.min(u.y0, a.y0), x1: Math.max(u.x1, a.x1), y1: Math.max(u.y1, a.y1) }));
    const pad = 20;
    const area = { x: b.x0 - pad, y: b.y0 - pad, width: b.x1 - b.x0 + 2 * pad, height: b.y1 - b.y0 + 2 * pad };
    const mask = svgEl('mask', { id, maskUnits: 'userSpaceOnUse', ...area });
    // First, so that the copies of the shapes stay the last children, as for every outline.
    g.insertBefore(mask, g.firstChild);
    svgEl('rect', { ...area, fill: 'white' }, mask);
    for (const a of areas) svgEl('circle', { cx: (a.x0 + a.x1) / 2, cy: (a.y0 + a.y1) / 2, r: Math.max(a.x1 - a.x0, a.y1 - a.y0) / 2, fill: 'black' }, mask);
    g.setAttribute('mask', `url(#${id})`);
  }

  /**
   * Lights up Mermaid's own edge between two nodes. Returns `false` when there is no such edge,
   * or it has no id to style it by; the caller then draws its own line.
   */
  private lightEdge(rules: string[], a: string, b: string, tone: number, kind: 'on' | 'consider' | 'alt', oneWay: boolean): boolean {
    const found = edgeBetween(this.edges, a, b);
    if (!found || !found.edge.element.id) return false;
    const { edge, forward } = found;
    const sel = `${this.scope} #${CSS.escape(edge.element.id)}`;
    if (kind === 'alt') {
      rules.push(`${sel} { stroke: var(--ms-muted) !important; stroke-width: 1.5px !important; stroke-dasharray: 5 5 !important; }`);
    } else if (kind === 'consider') {
      rules.push(`${sel} { stroke: ${toneVar(tone)} !important; stroke-width: 2.5px !important; stroke-dasharray: 5 5 !important; }`);
    } else {
      const anyEnd = this.edges.find((x) => x.markerEnd)?.markerEnd ?? null;
      // One-way travel shows a head only at the end it goes to; a round trip keeps the edge's own heads,
      // and so does an edge whose ends are part of the notation (a class diagram's inheritance, say).
      const own = !oneWay || this.scene.map.notation;
      const width = this.widths.get(edge) ?? 1;
      const start = own ? this.toneMarker(edge.markerStart, tone, false, width) : forward ? 'none' : this.toneMarker(edge.markerEnd ?? anyEnd, tone, true);
      const end = own ? this.toneMarker(edge.markerEnd, tone, false, width) : forward ? this.toneMarker(edge.markerEnd ?? anyEnd, tone) : 'none';
      // Without a toned copy of an arrowhead, the edge keeps the arrowheads it was drawn with.
      const heads = start !== null && end !== null ? ` marker-start: ${start} !important; marker-end: ${end} !important;` : '';
      rules.push(`${sel} { stroke: ${toneVar(tone)} !important; stroke-width: 2.5px !important;${heads} }`);
    }
    return true;
  }

  /** The paths an item did not take: dashed candidates before the choice, then dashed with an ×. */
  private drawUntaken(rules: string[], m: Move, tone: number, decided: boolean): void {
    for (const x of m.not) {
      if (!this.boxes.has(x)) continue;
      const way = this.way(m.from, x);
      if (!this.lightEdge(rules, m.from, x, tone, decided ? 'alt' : 'consider', false)) {
        const el = this.take('alt');
        el.setAttribute('d', pathData(way));
        el.setAttribute('style', `--ms-tone: ${toneVar(tone)}`);
        el.classList.toggle('ms-consider', !decided);
      }
      if (decided) this.putX(this.crossOn(way), false);
    }
  }

  /**
   * Where the × of a path not taken goes: near the fork, at the first of a few points along the
   * way where it covers no text written on an edge (Mermaid puts that text at different points
   * along an edge in different versions).
   */
  private crossOn(way: Point[]): Point {
    const labels = this.scene.map.labels;
    for (const at of CROSS_AT) {
      const [x, y] = pointAt(way, at);
      const box = { x0: x - CROSS_HALF[0], y0: y - CROSS_HALF[1], x1: x + CROSS_HALF[0], y1: y + CROSS_HALF[1] };
      if (labels.every((l) => overlap(box, l) === 0)) return [x, y];
    }
    return pointAt(way, CROSS_AT[0] as number);
  }

  /** The overview: step numbers of one group placed on the edges they use. */
  private drawBadges(group: number): void {
    const layer = this.layers.badges;
    const circle = (p: Point, text: string) => {
      const g = svgEl('g', { class: 'ms-badge', transform: `translate(${p[0]},${p[1]})` }, layer);
      svgEl('circle', { r: 11 }, g);
      svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g).textContent = text;
    };
    const byPath = new Map<string, { points: Point[]; numbers: number[] }>();
    const corner = new Map<string, number>();
    this.scene.plans.forEach((plan, index) => {
      if (plan.step.group !== group) return;
      const number = index + 1;
      const moves = plan.moves.filter((m) => !m.copy);
      if (moves.length === 0) {
        const id = plan.active[0];
        const box = id === undefined ? undefined : this.boxes.get(id) ?? this.parts.get(id)?.box;
        if (!id || !box) return;
        const c = (corner.get(id) ?? 0) + 1;
        corner.set(id, c);
        circle([box.x0 + 2 + (c - 1) * 24, box.y1 - 2], String(number));
        return;
      }
      for (const m of moves) {
        const target = m.via ?? m.to;
        // A message keeps the way it goes; the ends of anything else are put in order, so that going one way or the other is one path.
        const ridden = this.rides?.messages.has(target) === true;
        const ends = (ridden ? [m.from, target] : [m.from, target].sort()) as [string, string];
        // A message is one path whoever rides it, from wherever the rider was.
        const key = ridden ? target : ends.join('\u0000');
        let entry = byPath.get(key);
        if (!entry) {
          entry = { points: this.way(ends[0], ends[1]), numbers: [] };
          byPath.set(key, entry);
        }
        entry.numbers.push(number);
      }
    });
    for (const { points, numbers } of byPath.values()) {
      if (numbers.length * 26 > lengthOf(points)) {
        const p = pointAt(points, 0.5);
        const g = svgEl('g', { class: 'ms-badge', transform: `translate(${p[0]},${p[1]})` }, layer);
        const rect = svgEl('rect', { y: -11, height: 22, rx: 11 }, g);
        const text = svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
        text.textContent = numbers.join('·');
        const w = text.getComputedTextLength() + 16;
        rect.setAttribute('width', String(w));
        rect.setAttribute('x', String(-w / 2));
      } else {
        numbers.forEach((n, j) => circle(pointAt(points, (j + 1) / (numbers.length + 1)), String(n)));
      }
    }
  }
}

function pathData(points: Point[]): string {
  return 'M' + points.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L');
}

function arrowTransform(points: Point[]): string {
  const a = points[points.length - 2] as Point;
  const b = points[points.length - 1] as Point;
  return `translate(${b[0]},${b[1]}) rotate(${(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI})`;
}

/** Sets an attribute to a value, or removes it for `null`. */
function put(el: Element, name: string, value: string | null): void {
  if (value === null) el.removeAttribute(name);
  else el.setAttribute(name, value);
}

/** The area two boxes share. */
function overlap(a: Box, b: Box): number {
  return Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
}

/** The smallest box that holds both. */
function union(a: Box, b: Box): Box {
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

/** True when two boxes touch or overlap; a box may have no width or no height (that of a straight edge). */
function meets(a: Box, b: Box): boolean {
  return a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
}

/** True when the straight line from `p` to `q` passes through the box (Liang–Barsky clipping). */
function crosses(box: Box, p: Point, q: Point): boolean {
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  let t0 = 0;
  let t1 = 1;
  for (const [d, room] of [[-dx, p[0] - box.x0], [dx, box.x1 - p[0]], [-dy, p[1] - box.y0], [dy, box.y1 - p[1]]] as const) {
    if (d === 0) {
      if (room < 0) return false;
      continue;
    }
    const t = room / d;
    if (d < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return true;
}

/** The width of a path drawn as a line with no fill, in its own units (a band, when wide), or `null` for any other shape. */
function bandOf(shape: SVGGraphicsElement): number | null {
  if (shape.localName !== 'path') return null;
  const style = getComputedStyle(shape);
  const width = parseFloat(style.strokeWidth);
  return style.fill === 'none' && width > 0 ? width : null;
}

/** The arrowheads of a line (a message of a sequence diagram, an edge that is drawn with marks at its ends), or `null` when it has none. */
function headsOf(shape: SVGGraphicsElement): Heads | null {
  if (!['path', 'line', 'polyline', 'polygon'].includes(shape.localName)) return null;
  const style = getComputedStyle(shape);
  const id = (ref: string): string | null => /url\(["']?#([^"')]+)["']?\)/.exec(ref)?.[1] ?? null;
  const start = id(style.markerStart);
  const end = id(style.markerEnd);
  return start || end ? { start, end, width: parseFloat(style.strokeWidth) || 1 } : null;
}
