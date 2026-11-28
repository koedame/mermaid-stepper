/*
 * Reads what Mermaid drew. This file is the only place that knows the shape of Mermaid's SVG:
 *
 *   node    <g class="node" id="<svg id>-flowchart-<node ID>-<n>">   (Mermaid 11 and 12)
 *           <g class="node" id="<svg id>-state-<state ID>-<n>">
 *           Mermaid 10 drops the "<svg id>-" prefix; that form is read too.
 *   edge    <path> under an element with the class "edgePaths", or with data-edge="true".
 *           State diagram edges carry no hint of their ends, so the ends of every edge are
 *           found by geometry: the node nearest to each end of the path.
 *   label   <g class="edgeLabel"> (the text written on an edge), read only for where it is.
 *   title   <g class="cluster-label"> (the title of a subgraph or a composite state), the same.
 *
 * Labels are left out: with HTML labels, a label is a <foreignObject> whose content the author
 * wrote, and it may hold SVG that looks like nodes or edges.
 *
 * The SVG is only read here, never changed.
 */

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
  /** Points along the path, from its start to its end. */
  points: Point[];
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
  /** Edges Mermaid drew whose ends are not both at a node (an edge to a subgraph, say); they are not followed. */
  unmatched: number;
}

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

const NODE_ID = /^(?:flowchart|state)-(.+)-\d+$/s;

/** The Mermaid node ID of a node element, or `null` when its id has another shape. */
export function nodeIdOf(element: Element, svgId: string): string | null {
  let id = element.id;
  if (svgId !== '' && id.startsWith(svgId + '-')) id = id.slice(svgId.length + 1);
  return NODE_ID.exec(id)?.[1] ?? null;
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
 * between them. Returns `null` when no node could be found, for example with a Mermaid
 * version whose SVG has another shape.
 */
export function readDiagram(svg: SVGSVGElement): DiagramMap | null {
  const toRoot = rootTransform(svg);
  const nodes = new Map<string, DiagramNode>();
  for (const el of ownElements<SVGGraphicsElement>(svg, 'g.node')) {
    const id = nodeIdOf(el, svg.id);
    if (id === null || nodes.has(id)) continue;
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
  const paths = new Set(ownElements<SVGPathElement>(svg, '.edgePaths path, path[data-edge="true"]'));
  // An edge has count + 1 points; this many fit for each edge within the diagram's limit.
  const share = Math.floor(DIAGRAM_POINTS / Math.max(1, paths.size)) - 1;
  for (const path of paths) {
    const length = path.getTotalLength();
    if (!(length > 0)) continue;
    const count = Math.max(1, Math.min(EDGE_POINTS - 1, share, Math.max(MIN_EDGE_POINTS, Math.round(length / POINT_SPACING))));
    const map = toRoot(path);
    const points: Point[] = [];
    for (let k = 0; k <= count; k++) {
      const p = path.getPointAtLength((length * k) / count);
      points.push(map(p.x, p.y));
    }
    const from = nearest(points[0] as Point);
    const to = nearest(points[points.length - 1] as Point);
    if (from === null || to === null) {
      unmatched++;
      continue;
    }
    edges.push({ from, to, points, element: path, markerStart: markerOf(path, 'start'), markerEnd: markerOf(path, 'end') });
  }
  /** The boxes of the elements that show some text. */
  const textBoxes = (selector: string): Box[] => {
    const out: Box[] = [];
    for (const el of ownElements<SVGGraphicsElement>(svg, selector)) {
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
  return { nodes, edges, labels: textBoxes('g.edgeLabel'), titles: textBoxes('g.cluster-label'), unmatched };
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
