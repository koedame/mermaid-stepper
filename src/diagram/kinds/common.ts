/*
 * What the readers of every kind of diagram return, and the helpers they share. A reader only
 * reads what Mermaid drew, never changes it, and does not take elements inside a <foreignObject>
 * (the content of a label, which the author wrote and which may hold SVG that looks like
 * Mermaid's own) for parts of the drawing. It reads the text of a label, as the text it shows.
 */

export type Point = [number, number];

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A place items can wait at, or another part that can carry a note, a flag or a bar. */
export interface DiagramNode extends Box {
  id: string;
  element: SVGGraphicsElement;
}

export interface DiagramEdge {
  from: string;
  to: string;
  /** Points along the path, from its start to its end. They are read the first time they are asked for. */
  readonly points: Point[];
  /** The box around the path. */
  box: Box;
  element: SVGPathElement;
  markerStart: string | null;
  markerEnd: string | null;
}

/**
 * A part of the drawing that a script can name: a node, a subgraph, a message, a task, a commit…
 * It is named by its `id`, its `text` in quotes, or its `number` (`#3`).
 */
export interface Part {
  /** How the player knows it once a script's name is matched: a node's ID in the kinds of nodes and edges, otherwise its role and number. */
  key: string;
  /** What it is, in the words of its kind ("node", "subgraph", "message", "task"…). */
  role: string;
  /** The ID the source gave it, as the drawing keeps it, or `null`. */
  id: string | null;
  /** The text it shows, white space collapsed; `null` when it shows none. */
  text: string | null;
  /** Its number in the order the parts it is counted with are written, from 1; `null` when it is not counted. */
  number: number | null;
  /** Whether items can be on it. */
  place: boolean;
  /** The element that stands for it. */
  element: SVGGraphicsElement;
  /** Its box, in the coordinates of the outer svg. */
  box: Box;
  /**
   * The shapes a lit part is outlined by, drawn over them in the overlay. Empty for a node of the
   * kinds of nodes and edges, which is lit by restyling its own shapes, as before.
   */
  outline: SVGGraphicsElement[];
  /** Everything Mermaid drew for it alone, hidden with it. */
  with: SVGGraphicsElement[];
  /** The keys of the parts that must be drawn for it to be drawn: the one it is in, or the two ends of a message. */
  within: string[];
  /** Round areas (their boxes) its outline is not drawn over: the number of a message, say, which it would cover. */
  clear?: Box[];
}

/** A line between two parts, drawn only while both are: an edge with its text, an arrow of a git graph. */
export interface Link {
  from: string;
  to: string;
  /** What is drawn for it: its path, its text, the marks at its ends. */
  with: SVGGraphicsElement[];
}

/** A message an item can ride (a sequence diagram's): where it goes from and to, and where items wait once they have come. */
export interface Ride {
  /** The keys of the participants it goes from and to. */
  from: string;
  to: string;
  /** Points along it, from the sender's life line to the receiver's; read when first asked for. */
  points: () => Point[];
  /** Where an item waits once it has come: on the receiver's life line, at the height the arrow ends. */
  rest: Point;
  /** The keys of the parts lit while an item rides it (the frames round it, the activation bar it ends at): they are not named by a script. */
  extras: () => string[];
}

export interface Rides {
  messages: Map<string, Ride>;
  /** The x of the life line of each participant, by its key. */
  lives: Map<string, number>;
  /** The parts that are lit with a ride: not parts a script can name. */
  extras: Part[];
}

export interface DiagramMap {
  /** The parts the overlay draws at: where items wait, and where notes, flags and bars go. */
  nodes: Map<string, DiagramNode>;
  /** The lines items follow between those parts. */
  edges: DiagramEdge[];
  /** Where the text written on edges is. */
  labels: Box[];
  /** Where the titles of subgraphs and composite states are. */
  titles: Box[];
  /** Edges Mermaid drew whose ends are not both at a place (an edge to a subgraph or to a block that holds blocks, say); they are not followed. */
  unmatched: number;
  /** How a lit node is painted: selectors, inside a node, of its shapes to outline and fill, and of those only to outline. */
  paint: { shapes: string[]; outlines: string[] };
  /**
   * True when the ends of an edge are part of the notation (a class diagram's inheritance, an ER
   * diagram's cardinalities): a lit edge keeps them rather than pointing the way an item goes.
   */
  notation: boolean;
  /** Every part a script can name. */
  parts: Part[];
  /** The lines drawn only while both their ends are. */
  links: Link[];
  /**
   * Why the numbers `#n` of this drawing cannot be matched with the order the source writes its
   * parts in, or `null` when they can (or the kind has none).
   */
  doubt: string | null;
  /** The messages items ride, in a sequence diagram. */
  rides?: Rides;
  /** The shape Mermaid paints behind the whole diagram, when it paints one: what the overlay draws on, rather than the page. */
  background?: SVGGraphicsElement;
  /**
   * True when the parts are tiles in colours of their own on the page, and nothing is painted
   * behind them (C4): the page is what the overlay draws on, not the fill most tiles have.
   */
  onPage?: boolean;
}

/** The elements matching `selector` that Mermaid drew itself, not ones inside a label. */
export function ownElements<E extends Element>(root: ParentNode, selector: string): E[] {
  return Array.from(root.querySelectorAll<E>(selector)).filter((el) => !el.closest('foreignObject'));
}

/**
 * True when Mermaid drew shapes of the diagram with the hand-drawn look (`look: handDrawn`): rough
 * paths in place of the shapes a reader takes parts by, some of them empty.
 */
export const isHandDrawn = (svg: SVGSVGElement): boolean => ownElements(svg, '[data-look="handDrawn"]').length > 0;

/** The distance from a point to a box (0 inside it). */
export function distanceToBox(box: Box, p: Point): number {
  return Math.hypot(Math.max(box.x0 - p[0], 0, p[0] - box.x1), Math.max(box.y0 - p[1], 0, p[1] - box.y1));
}

/**
 * For an element, the map from its own coordinates to the coordinates of the outer `svg`. The
 * element's position on screen is asked for once, however many points are mapped.
 */
export function rootTransform(svg: SVGSVGElement): (el: SVGGraphicsElement) => (x: number, y: number) => Point {
  const rootCtm = svg.getScreenCTM();
  const inverse = rootCtm ? rootCtm.inverse() : null;
  return (el) => {
    const ctm = el.getScreenCTM();
    if (!inverse || !ctm) return (x, y) => [x, y];
    const m = inverse.multiply(ctm);
    return (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  };
}

export type Extent = Pick<DOMRect, 'x' | 'y' | 'width' | 'height'>;

export function extentOf(el: SVGGraphicsElement): Extent {
  const bb = el.getBBox();
  if (bb.width > 0 && bb.height > 0) return bb;
  if (el.localName === 'rect') {
    const { x, y, width, height } = el as SVGRectElement;
    return { x: x.baseVal.value, y: y.baseVal.value, width: width.baseVal.value, height: height.baseVal.value };
  }
  if (el.localName === 'circle') {
    const { cx, cy, r } = el as SVGCircleElement;
    return { x: cx.baseVal.value - r.baseVal.value, y: cy.baseVal.value - r.baseVal.value, width: 2 * r.baseVal.value, height: 2 * r.baseVal.value };
  }
  return bb;
}

/**
 * The box of an element in the coordinates of the outer svg, from all four corners of its own
 * box, so that a rotated element (the label of a git graph's commit) is covered.
 */
export function boxer(svg: SVGSVGElement): (el: SVGGraphicsElement) => Box {
  const toRoot = rootTransform(svg);
  return (el) => {
    let bb: Extent;
    try {
      bb = extentOf(el);
    } catch {
      return { x0: 0, y0: 0, x1: 0, y1: 0 };
    }
    const map = toRoot(el);
    const pts = [map(bb.x, bb.y), map(bb.x + bb.width, bb.y), map(bb.x, bb.y + bb.height), map(bb.x + bb.width, bb.y + bb.height)];
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
}

/** The smallest box that holds the boxes that have a size (or the first box, when none has). */
export function union(boxes: Box[]): Box {
  const real = boxes.filter((b) => b.x1 > b.x0 || b.y1 > b.y0);
  if (real.length === 0) return boxes[0] ?? { x0: 0, y0: 0, x1: 0, y1: 0 };
  return {
    x0: Math.min(...real.map((b) => b.x0)),
    y0: Math.min(...real.map((b) => b.y0)),
    x1: Math.max(...real.map((b) => b.x1)),
    y1: Math.max(...real.map((b) => b.y1)),
  };
}

export const centre = (b: Box): Point => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];

/** True when a point is inside a box. */
export const inside = (b: Box, p: Point): boolean => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;

/** Elements whose start and end are the edge between two words of text, as a line break is. */
const BREAKS = new Set(['br', 'p', 'div', 'li', 'tr', 'td', 'th', 'tspan', 'text', 'foreignobject']);
/** Elements whose text is not shown. */
const UNSHOWN = new Set(['title', 'desc', 'style', 'script']);

/**
 * The text an element shows, as a script compares it: lines, <tspan> rows and HTML blocks are
 * joined by one space, each run of white space is one space, and the ends are trimmed. `null` for
 * no element.
 */
export function drawnText(el: Element | null | undefined): string {
  if (!el) return '';
  const out: string[] = [];
  const walk = (n: Node): void => {
    if (n.nodeType === 3) {
      out.push((n as Text).data);
      return;
    }
    if (n.nodeType !== 1) return;
    const name = (n as Element).localName.toLowerCase();
    if (UNSHOWN.has(name)) return;
    const breaks = BREAKS.has(name);
    if (breaks) out.push(' ');
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
    if (breaks) out.push(' ');
  };
  walk(el);
  return out.join('').replace(/\s+/g, ' ').trim();
}

/** The node ID in an element id that Mermaid wrote as "<svg id>-<ID>", or `null`. */
export function afterSvgId(svg: SVGSVGElement, id: string): string | null {
  return svg.id !== '' && id.startsWith(`${svg.id}-`) ? id.slice(svg.id.length + 1) : null;
}

/**
 * Items follow an edge by points read along it: never more than EDGE_POINTS along one edge or
 * DIAGRAM_POINTS along all the edges of a diagram. A few characters of source can make Mermaid
 * draw an edge millions of units long, or thousands of edges, and reading them, and moving items
 * along them on every frame, must stay quick.
 */
export const EDGE_POINTS = 200;
export const DIAGRAM_POINTS = 20_000;

/**
 * Points along a line or path, from its start to its end, in the coordinates of the outer svg,
 * read when first asked for: `count` spaces between them, fewer when the diagram has so many
 * edges, `among`, that they would read more than DIAGRAM_POINTS in all. The map to those
 * coordinates is taken now: the player widens the drawing's viewBox afterwards, which moves the
 * svg and the line together.
 */
export function pointsAlong(svg: SVGSVGElement, el: SVGGeometryElement, count: number, among: number): () => Point[] {
  count = Math.max(1, Math.min(count, Math.floor(DIAGRAM_POINTS / Math.max(1, among)) - 1));
  const map = rootTransform(svg)(el);
  let points: Point[] | null = null;
  return () => {
    if (points !== null) return points;
    points = [];
    let length = 0;
    try {
      length = el.getTotalLength();
    } catch {
      length = 0;
    }
    if (!(length > 0)) return points;
    for (let k = 0; k <= count; k++) {
      const p = el.getPointAtLength((length * k) / count);
      points.push(map(p.x, p.y));
    }
    return points;
  };
}

/** The two ends of a line or path, in the coordinates of the outer svg (none when it cannot be measured). */
export function endsOf(svg: SVGSVGElement, el: SVGGeometryElement): [Point, Point] | [null, null] {
  let length = 0;
  try {
    length = el.getTotalLength();
  } catch {
    return [null, null];
  }
  if (!(length >= 0)) return [null, null];
  const map = rootTransform(svg)(el);
  const a = el.getPointAtLength(0);
  const b = el.getPointAtLength(length);
  return [map(a.x, a.y), map(b.x, b.y)];
}

/** Sorts in place by several numeric keys, each compared with a tolerance of half a unit. */
export function sortBy<T>(items: T[], ...keys: ((t: T) => number)[]): T[] {
  return items.sort((a, b) => {
    for (const k of keys) {
      const d = k(a) - k(b);
      if (Math.abs(d) > 0.5) return d;
    }
    return 0;
  });
}

/** True when `v` is between `a0` and `a1`, with `slack`. */
export const spans = (a0: number, a1: number, v: number, slack = 0.5): boolean => v >= a0 - slack && v <= a1 + slack;

/**
 * The key of a part that is not a node of the kinds of nodes and edges: its role and its place
 * among the parts of that role, after an "@".
 */
export const keyOf = (role: string, n: number): string => `@${role}:${n}`;

/** The shapes in an element (not in a label), for outlining it. */
export function shapesIn(el: Element, selector = ':scope > rect, :scope > path, :scope > circle, :scope > ellipse, :scope > polygon, :scope > line'): SVGGraphicsElement[] {
  return Array.from(el.querySelectorAll<SVGGraphicsElement>(selector)).filter((s) => !s.closest('foreignObject'));
}

/** What a reader returns: the drawing read, or `null` when it could not be. */
export type Reading = DiagramMap | null;

/**
 * How a reader says why it does not read a drawing its source should give: it is called with what
 * did not match, in words an author can act on (the reason follows "because" in the mistake shown
 * with the diagram), and returns the `null` the reader returns.
 */
export type Why = (reason: string) => null;

/** For a reading nobody asks the reason of. */
export const unasked: Why = () => null;

/** A text as a mistake quotes it: in quotes, cut after 40 characters. */
export const quoted = (text: string): string => `"${text.length > 40 ? `${text.slice(0, 40)}…` : text}"`;

/**
 * Builds the map of a kind whose parts are not nodes and edges: the parts the overlay draws at are
 * the places and the parts that are not in another (`containers` are left out: their boxes hold
 * other parts, and items beside a part would always cover them).
 */
export function partsMap(parts: Part[], options: { rides?: Rides; edges?: DiagramEdge[]; links?: Link[]; titles?: Box[]; labels?: Box[]; containers?: Set<string>; doubt?: string | null; paint?: DiagramMap['paint']; background?: SVGGraphicsElement; onPage?: boolean } = {}): DiagramMap {
  const nodes = new Map<string, DiagramNode>();
  for (const p of parts) {
    if (options.containers?.has(p.role) && !p.place) continue;
    nodes.set(p.key, { id: p.key, element: p.element, ...p.box });
  }
  return {
    nodes,
    edges: options.edges ?? [],
    labels: options.labels ?? [],
    titles: options.titles ?? [],
    unmatched: 0,
    paint: options.paint ?? { shapes: [], outlines: [] },
    notation: false,
    parts,
    links: options.links ?? [],
    doubt: options.doubt ?? null,
    ...(options.background ? { background: options.background } : {}),
    ...(options.onPage ? { onPage: true } : {}),
    ...(options.rides ? { rides: options.rides } : {}),
  };
}
