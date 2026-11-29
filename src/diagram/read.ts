/*
 * Reads what Mermaid drew. This file is the only place that knows the shape of Mermaid's SVG, kind
 * by kind (SHAPES below). In Mermaid 11 and 12 the id of a node is the id of the SVG, a "-", and:
 *
 *   flowchart, swimlane  flowchart-<node ID>-<n>   (Mermaid 10 drops the "<svg id>-" prefix; that form is read too)
 *   state diagram        state-<state ID>-<n>
 *   class diagram        classId-<class name>-<n>
 *   ER diagram           entity-<entity name>-<n>
 *   requirement diagram  <requirement or element name>
 *   block diagram        <block ID>              (a block that holds other blocks is not a place)
 *   use case diagram     usecase-<actor or use case ID>
 *   agentflow            agentflow-<node ID>-<n>
 *
 *   edge    <path> under an element with the class "edgePaths", or with data-edge="true"; in a
 *           block diagram also a <path> right under <g class="block"> (Mermaid 11.16 marks it no
 *           other way). The ends of an edge are found by geometry, the node nearest to each end of
 *           the path, except in a block diagram: there blocks touch, and an edge between two of
 *           them is a few units long, so its ends are read from its id, which ends in
 *           "-<from>-<to>" (with the SVG's id once or twice before it). An edge whose id names
 *           a block that holds other blocks, or (where ids are "L_<from>_<to>_<n>") a subgraph,
 *           is not followed: ELK ends such an edge close to a node inside it.
 *   label   <g class="edgeLabel"> (the text written on an edge), and the multiplicities at the
 *           ends of a class diagram's relations, read only for where they are.
 *   title   <g class="cluster-label"> (the title of a subgraph, a composite state, a lane or a
 *           system boundary), the same.
 *
 * Labels are left out: with HTML labels, a label is a <foreignObject> whose content the author
 * wrote, and it may hold SVG that looks like nodes or edges.
 *
 * The SVG is only read here, never changed.
 */

import type { DiagramKind } from '../script/types.js';

export type Point = [number, number];

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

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

export interface DiagramMap {
  nodes: Map<string, DiagramNode>;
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
}

/** What the drawing of one kind of diagram looks like. */
interface Shape {
  /** The node ID in the id of a node element, once the SVG's id and "-" are taken off its front. */
  id: RegExp;
  /** Node elements that hold other nodes, and are not places themselves. */
  group: string | null;
  edges: string;
  labels: string;
  /** Inside a node: the shapes a lit node outlines and fills, and those it only outlines. */
  paint: { shapes: string[]; outlines: string[] };
  notation: boolean;
  /** Whether the ends of an edge are named at the end of its id. */
  namedEnds: boolean;
  /** Whether an edge id names its ends as "L_<from>_<to>_<n>", so that an edge to a subgraph can be told. */
  subgraphEnds: boolean;
}

/** The shapes a lit node of a flowchart is painted on, which the other kinds share. */
const SHAPES_LIT = ['> rect', '> polygon', '> circle', '> ellipse', '> path', '.label-container', '.label-container > path'];
const EDGES = '.edgePaths path, path[data-edge="true"]';

const shape = (id: RegExp, more: Partial<Shape> = {}): Shape => ({
  id,
  group: null,
  edges: EDGES,
  labels: 'g.edgeLabel',
  paint: { shapes: SHAPES_LIT, outlines: [] },
  notation: false,
  namedEnds: false,
  subgraphEnds: false,
  ...more,
});

const SHAPES: Record<DiagramKind, Shape> = {
  flowchart: shape(/^flowchart-(.+)-\d+$/s, { subgraphEnds: true }),
  stateDiagram: shape(/^state-(.+)-\d+$/s),
  swimlane: shape(/^flowchart-(.+)-\d+$/s, { subgraphEnds: true }),
  agentflow: shape(/^agentflow-(.+)-\d+$/s, { subgraphEnds: true }),
  // Classes are drawn with their box in a group of paths; relations end in UML's marks.
  classDiagram: shape(/^classId-(.+)-\d+$/s, { labels: 'g.edgeLabel, g.edgeTerminals', notation: true }),
  // An entity with attributes has its box in g.outer-path, with the rows of its attributes drawn over it.
  erDiagram: shape(/^entity-(.+)-\d+$/s, { paint: { shapes: [...SHAPES_LIT, '> .outer-path > path'], outlines: [] }, notation: true }),
  requirementDiagram: shape(/^(.+)$/s, { notation: true }),
  block: shape(/^(.+)$/s, { group: ':scope > rect.composite', edges: `${EDGES}, g.block > path`, namedEnds: true }),
  // An actor is a stick figure, with an invisible box around it for its size.
  usecase: shape(/^usecase-(.+)$/s, { paint: { shapes: SHAPES_LIT, outlines: ['.usecase-actor-stick'] } }),
};

/** How far (in SVG units) the end of an edge may be from a node and still belong to it. */
const END_DISTANCE = 30;

/**
 * Points are read every POINT_SPACING units along an edge, at least MIN_EDGE_POINTS of them, but
 * never more than EDGE_POINTS along one edge or DIAGRAM_POINTS along all the edges of a diagram:
 * a few characters of source can make Mermaid draw an edge millions of units long, and reading
 * it, and moving items along it on every frame, must stay quick. A longer edge is followed with
 * points further apart.
 */
const POINT_SPACING = 6;
const MIN_EDGE_POINTS = 8;
export const EDGE_POINTS = 200;
export const DIAGRAM_POINTS = 20_000;

/** The Mermaid node ID of a node element of a kind of diagram, or `null` when its id has another shape. */
export function nodeIdOf(element: Element, svgId: string, kind: DiagramKind = 'flowchart'): string | null {
  const form = SHAPES[kind];
  let id = element.id;
  if (svgId !== '' && id.startsWith(svgId + '-')) id = id.slice(svgId.length + 1);
  return form.id.exec(id)?.[1] ?? null;
}

/**
 * The two nodes a block diagram's edge id names at its end ("…-<from>-<to>"; Mermaid does not take
 * "-" in a block ID), or `null` when they are not both places: an edge to a block that holds
 * other blocks is not followed.
 */
function endsInId(id: string, nodes: Map<string, DiagramNode>): [string, string] | null {
  const parts = id.split('-');
  const from = parts[parts.length - 2];
  const to = parts[parts.length - 1];
  return from !== undefined && to !== undefined && nodes.has(from) && nodes.has(to) ? [from, to] : null;
}

/** True when an edge id of the form "L_<from>_<to>_<n>" has a subgraph (that is not also a node) at one end. */
function toSubgraph(edgeId: string, subgraphs: string[], nodes: Map<string, DiagramNode>): boolean {
  const base = edgeId.replace(/_\d+$/, '');
  return subgraphs.some((s) => !nodes.has(s) && (base.startsWith(`L_${s}_`) || base.endsWith(`_${s}`)));
}

/** The elements matching `selector` that Mermaid drew itself, not ones inside a label. */
export function ownElements<E extends Element>(svg: SVGSVGElement, selector: string): E[] {
  return Array.from(svg.querySelectorAll<E>(selector)).filter((el) => !el.closest('foreignObject'));
}

/** The distance from a point to a box (0 inside it). */
export function distanceToBox(box: Box, p: Point): number {
  return Math.hypot(Math.max(box.x0 - p[0], 0, p[0] - box.x1), Math.max(box.y0 - p[1], 0, p[1] - box.y1));
}

function markerOf(path: Element, end: 'start' | 'end'): string | null {
  return /url\(\s*["']?#([^)"']+)/.exec(path.getAttribute(`marker-${end}`) ?? '')?.[1] ?? null;
}

/**
 * Returns the nodes (with their boxes in the coordinates of the outer `svg`) and the edges
 * between them, read as a diagram of `kind` (a hand-made drawing in the shape of a flowchart is
 * read as one). Returns `null` when no node could be found, for example with a Mermaid version
 * whose SVG has another shape.
 */
export function readDiagram(svg: SVGSVGElement, kind: DiagramKind = 'flowchart'): DiagramMap | null {
  const form = SHAPES[kind];
  const toRoot = rootTransform(svg);
  const nodes = new Map<string, DiagramNode>();
  /** Nodes that hold other nodes: their titles are kept, as those of subgraphs are. */
  const groups: SVGGraphicsElement[] = [];
  for (const el of ownElements<SVGGraphicsElement>(svg, 'g.node')) {
    const id = nodeIdOf(el, svg.id, kind);
    if (id === null || nodes.has(id)) continue;
    if (form.group !== null && el.querySelector(form.group)) {
      groups.push(el);
      continue;
    }
    const bb = el.getBBox();
    const map = toRoot(el);
    const a = map(bb.x, bb.y);
    const b = map(bb.x + bb.width, bb.y + bb.height);
    nodes.set(id, {
      id,
      element: el,
      x0: Math.min(a[0], b[0]),
      y0: Math.min(a[1], b[1]),
      x1: Math.max(a[0], b[0]),
      y1: Math.max(a[1], b[1]),
    });
  }
  if (nodes.size === 0) return null;

  const nearest = (p: Point): string | null => {
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const n of nodes.values()) {
      const d = distanceToBox(n, p);
      if (d < bestDistance) {
        bestDistance = d;
        best = n.id;
      }
    }
    return bestDistance < END_DISTANCE ? best : null;
  };

  const edges: DiagramEdge[] = [];
  let unmatched = 0;
  const paths = new Set(ownElements<SVGPathElement>(svg, form.edges));
  // An edge has count + 1 points; this many fit for each edge within the diagram's limit.
  const share = Math.floor(DIAGRAM_POINTS / Math.max(1, paths.size)) - 1;
  // The names of the subgraphs, to tell an edge to one (which ELK ends close to a node inside it).
  const subgraphs = form.subgraphEnds
    ? ownElements(svg, 'g.cluster').map((c) => c.getAttribute('data-id') ?? (svg.id !== '' && c.id.startsWith(`${svg.id}-`) ? c.id.slice(svg.id.length + 1) : c.id)).filter((s) => s !== '')
    : [];
  for (const path of paths) {
    const length = path.getTotalLength();
    if (!(length > 0)) continue;
    const count = Math.max(1, Math.min(EDGE_POINTS - 1, share, Math.max(MIN_EDGE_POINTS, Math.round(length / POINT_SPACING))));
    const map = toRoot(path);
    const at = (d: number): Point => {
      const p = path.getPointAtLength(d);
      return map(p.x, p.y);
    };
    let ends: [string | null, string | null];
    if (form.namedEnds) ends = endsInId(path.id, nodes) ?? [null, null];
    else if (subgraphs.length > 0 && toSubgraph(path.getAttribute('data-id') ?? path.id, subgraphs, nodes)) ends = [null, null];
    else ends = [nearest(at(0)), nearest(at(length))];
    const [from, to] = ends;
    if (from === null || to === null) {
      unmatched++;
      continue;
    }
    // Reading the points of every edge is most of the time it takes to read a large diagram, and
    // only the edges items use or wait near are ever walked: their points are read when asked for.
    let points: Point[] | null = null;
    const bb = path.getBBox();
    const [x0, y0] = map(bb.x, bb.y);
    const [x1, y1] = map(bb.x + bb.width, bb.y + bb.height);
    edges.push({
      from,
      to,
      get points() {
        if (points === null) {
          points = [];
          for (let k = 0; k <= count; k++) points.push(at((length * k) / count));
        }
        return points;
      },
      box: { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) },
      element: path,
      markerStart: markerOf(path, 'start'),
      markerEnd: markerOf(path, 'end'),
    });
  }
  /** The boxes of the elements that show some text. */
  const textBoxes = (selector: string, within: SVGGraphicsElement[] = []): Box[] => {
    const out: Box[] = [];
    const found = within.length > 0 ? within.flatMap((g) => Array.from(g.querySelectorAll<SVGGraphicsElement>(selector))) : ownElements<SVGGraphicsElement>(svg, selector);
    for (const el of found) {
      if ((el.textContent ?? '').trim() === '') continue;
      const bb = el.getBBox();
      if (!(bb.width > 0 && bb.height > 0)) continue;
      const map = toRoot(el);
      const a = map(bb.x, bb.y);
      const b = map(bb.x + bb.width, bb.y + bb.height);
      out.push({ x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) });
    }
    return out;
  };
  const titles = textBoxes('g.cluster-label');
  if (groups.length > 0) titles.push(...textBoxes(':scope > g.label', groups));
  return { nodes, edges, labels: textBoxes(form.labels), titles, unmatched, paint: form.paint, notation: form.notation };
}

/**
 * For an element, the map from its own coordinates to the coordinates of the outer `svg`. The
 * element's position on screen is asked for once, however many points are mapped.
 */
function rootTransform(svg: SVGSVGElement): (el: SVGGraphicsElement) => (x: number, y: number) => Point {
  const rootCtm = svg.getScreenCTM();
  const inverse = rootCtm ? rootCtm.inverse() : null;
  return (el) => {
    const ctm = el.getScreenCTM();
    if (!inverse || !ctm) return (x, y) => [x, y];
    const m = inverse.multiply(ctm);
    return (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
  };
}

/** True when the diagram has been laid out on screen (a node has a size). */
export function hasSize(map: DiagramMap): boolean {
  for (const n of map.nodes.values()) if (n.x1 - n.x0 > 0 && n.y1 - n.y0 > 0) return true;
  return false;
}
