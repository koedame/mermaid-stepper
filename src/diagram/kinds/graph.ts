/*
 * Reads the kinds drawn as nodes and edges (SHAPES below). In Mermaid 11 and 12 the id of a node
 * is the id of the SVG, a "-", and:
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
 *   label   <g class="edgeLabel"> (the text written on an edge, with a <g class="label"> whose
 *           data-id is that of the edge's path), and the multiplicities at the ends of a class
 *           diagram's relations (<g class="edgeTerminals">, matched to the nearest end of an edge).
 *   title   <g class="cluster-label"> (the title of a subgraph, a composite state, a lane or a
 *           system boundary), the same.
 *   group   <g class="cluster"> (a subgraph, a lane, a system boundary), <g class="statediagram-
 *           cluster"> (a composite state, with its ID as data-id), and a block that holds other
 *           blocks. A part is in the smallest group whose box holds its middle.
 *
 * Mermaid 13 draws none of this by id: a node is a <g class="node"> whose data-id is its ID, and an
 * edge is an element with a data-ast of "e:<from>><to>" (also "edge:", "rel:", "relation:"), a
 * <g> that holds its path and its arrowheads, or the <path> itself with the arrowheads (class
 * "marker") after it. The ends of an edge are read from that data-ast; a label is a
 * <g class="edgeLabel"> with the data-id of its edge.
 *
 * The parts a script can name are the nodes (by their IDs, or the text of their names in quotes)
 * and the groups (the same); they are not numbered, so `#3` is an ID, as Mermaid can draw a node
 * called `#3`.
 */

import type { DiagramKind } from '../../script/types.js';
import { centre, DIAGRAM_POINTS, distanceToBox, drawnText, EDGE_POINTS, endsOf, extentOf, inside, isHandDrawn, ownElements, rootTransform, shapesIn, type Box, type DiagramEdge, type DiagramMap, type DiagramNode, type Link, type Part, type Point } from './common.js';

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
  /** Inside a node, the element whose text is its name (by default, the whole node). */
  name: (node: Element) => Element | null;
}

/** The kinds drawn as nodes and edges. */
export type GraphKind = 'flowchart' | 'stateDiagram' | 'classDiagram' | 'erDiagram' | 'requirementDiagram' | 'block' | 'swimlane' | 'usecase' | 'agentflow';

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
  name: (node) => node,
  ...more,
});

const SHAPES: Record<GraphKind, Shape> = {
  flowchart: shape(/^flowchart-(.+)-\d+$/s, { subgraphEnds: true }),
  stateDiagram: shape(/^state-(.+)-\d+$/s),
  swimlane: shape(/^flowchart-(.+)-\d+$/s, { subgraphEnds: true }),
  agentflow: shape(/^agentflow-(.+)-\d+$/s, { subgraphEnds: true }),
  // Classes are drawn with their box in a group of paths; relations end in UML's marks. The name is the class's, not its members'.
  classDiagram: shape(/^classId-(.+)-\d+$/s, { labels: 'g.edgeLabel, g.edgeTerminals', notation: true, name: (node) => node.querySelector(':scope > g.label-group') ?? node.querySelector(':scope > text.title') }),
  // An entity with attributes has its box in g.outer-path, with the rows of its attributes drawn over it.
  erDiagram: shape(/^entity-(.+)-\d+$/s, { paint: { shapes: [...SHAPES_LIT, '> .outer-path > path'], outlines: [] }, notation: true, name: (node) => node.querySelector(':scope > g.label.name') ?? node.querySelector(':scope > g.label') ?? node.querySelector(':scope > text.name') }),
  // A requirement shows its type in guillemets, then its name, then its fields.
  requirementDiagram: shape(/^(.+)$/s, { notation: true, name: (node) => Array.from(node.querySelectorAll(':scope > g.label, :scope > text.label.name')).find((l) => !/^<<.*>>$/.test(drawnText(l))) ?? null }),
  block: shape(/^(.+)$/s, { group: ':scope > rect.composite', edges: `${EDGES}, g.block > path`, namedEnds: true }),
  // An actor is a stick figure, with an invisible box around it for its size.
  usecase: shape(/^usecase-(.+)$/s, { paint: { shapes: SHAPES_LIT, outlines: ['.usecase-actor-stick'] } }),
};

export const GRAPH_KINDS = Object.keys(SHAPES) as GraphKind[];

/** True for the kinds drawn as nodes and edges. */
export function isGraphKind(kind: DiagramKind): kind is GraphKind {
  return Object.prototype.hasOwnProperty.call(SHAPES, kind);
}

/**
 * The key of a group: its place among the groups, written with a backquote and a double quote,
 * which no ID Mermaid draws a node by can hold both of (a class name in backquotes holds no
 * backquote, a quoted name no double quote), so a group never takes a node's key.
 */
const groupKey = (n: number): string => `\`"group:${n}`;

/** How far (in SVG units) the end of an edge may be from a node and still belong to it. */
const END_DISTANCE = 30;

/**
 * Points are read every POINT_SPACING units along an edge, at least MIN_EDGE_POINTS of them, but
 * never more than EDGE_POINTS along one edge or DIAGRAM_POINTS along all the edges of a diagram.
 * A longer edge is followed with points further apart.
 */
const POINT_SPACING = 6;
const MIN_EDGE_POINTS = 8;

/** The Mermaid node ID of a node element of a kind of diagram, or `null` when its id has another shape. */
export function nodeIdOf(element: Element, svgId: string, kind: GraphKind = 'flowchart'): string | null {
  if (element.hasAttribute('data-ast')) return element.getAttribute('data-id') || null;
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

function markerOf(path: Element, end: 'start' | 'end'): string | null {
  return /url\(\s*["']?#([^)"']+)/.exec(path.getAttribute(`marker-${end}`) ?? '')?.[1] ?? null;
}

/** What Mermaid 13 writes in the data-ast of an edge, after the kind of it: "<from>><to>" ("<from>-><to>" for the kinds that name their edges "edge", "rel" and "relation"). */
const EDGE_AST = /^(?:e|edge|rel|relation):(.+)$/s;
const EDGES_13 = '[data-ast^="e:"], [data-ast^="edge:"], [data-ast^="rel:"], [data-ast^="relation:"]';

/** The path of an edge Mermaid 13 drew, given the element that carries its data-ast (the path itself, or the <g> around it and its arrowheads). */
function edgePath13(el: Element): SVGPathElement | null {
  if (el instanceof SVGPathElement) return el.classList.contains('marker') ? null : el;
  return el.querySelector<SVGPathElement>(':scope > path:not(.marker)');
}

/** The ways the data-ast of an edge splits in the two IDs it joins (an ID can hold a ">" or end in a "-"; the ones that are drawn decide). */
function endsIn13(ast: string): [string, string][] {
  const body = EDGE_AST.exec(ast)?.[1] ?? '';
  const out: [string, string][] = [];
  for (let i = body.indexOf('>'); i >= 0; i = body.indexOf('>', i + 1)) {
    out.push([body.slice(0, i), body.slice(i + 1)]);
    if (body[i - 1] === '-') out.push([body.slice(0, i - 1), body.slice(i + 1)]);
  }
  return out;
}

/** The elements that are drawn with the path of an edge: its <g> (Mermaid 13 puts the path and its arrowheads in one), or the path and the arrowheads after it. */
function drawnWith(path: SVGPathElement): SVGGraphicsElement[] {
  const parent = path.parentElement;
  if (parent instanceof SVGGraphicsElement && parent.hasAttribute('data-ast')) return [parent];
  const out: SVGGraphicsElement[] = [path];
  for (let next = path.nextElementSibling; next instanceof SVGGraphicsElement && next.classList.contains('marker'); next = next.nextElementSibling) out.push(next);
  return out;
}

/** The id of the label of an edge (the data-id of its path, or of the <g> around it; before Mermaid 13, its id without the SVG's). */
function edgeIdOf(svg: SVGSVGElement, path: SVGPathElement): string {
  const parent = path.parentElement;
  const data = path.getAttribute('data-id') ?? (parent?.hasAttribute('data-ast') ? parent.getAttribute('data-id') : null);
  if (data) return data;
  return svg.id !== '' && path.id.startsWith(`${svg.id}-`) ? path.id.slice(svg.id.length + 1) : path.id;
}

/** An edge items do not follow, and the IDs its data-ast joins (Mermaid 13; none otherwise). */
interface Loose {
  path: SVGPathElement;
  named: [string, string][];
}

/** The ID of a group: its data-id, or its id without the SVG's id (and, in a state diagram, its "state-" and "-<n>"). */
function groupId(svg: SVGSVGElement, g: Element, kind: GraphKind): string | null {
  const data = g.getAttribute('data-id');
  if (data) return data;
  if (g.matches('g.node')) return nodeIdOf(g, svg.id, kind);
  const id = svg.id !== '' && g.id.startsWith(`${svg.id}-`) ? g.id.slice(svg.id.length + 1) : g.id;
  return id === '' ? null : id;
}

/**
 * Returns the nodes (with their boxes in the coordinates of the outer `svg`) and the edges
 * between them, read as a diagram of `kind` (a hand-made drawing in the shape of a flowchart is
 * read as one), with the parts a script can name. Returns `null` when no node could be found,
 * for example with a Mermaid version whose SVG has another shape.
 */
export function readGraph(svg: SVGSVGElement, kind: GraphKind = 'flowchart'): DiagramMap | null {
  // Hand-drawn nodes and groups have no shapes to light and outline: the diagram is not read.
  if (isHandDrawn(svg)) return null;
  const form = SHAPES[kind];
  const toRoot = rootTransform(svg);
  const nodes = new Map<string, DiagramNode>();
  /** Nodes that hold other nodes: their titles are kept, as those of subgraphs are. */
  const groups: SVGGraphicsElement[] = [];
  /** The IDs a data-ast of Mermaid 13 names a node by, where they differ from its data-id (a state diagram's "[*]start"). */
  const named13 = new Map<string, string>();
  for (const el of ownElements<SVGGraphicsElement>(svg, 'g.node')) {
    const id = nodeIdOf(el, svg.id, kind);
    if (id === null || nodes.has(id)) continue;
    const written = /^[a-z]+:(.+)$/s.exec(el.getAttribute('data-ast') ?? '')?.[1];
    if (written !== undefined && written !== id) named13.set(written, id);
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
  /** The edges items do not follow (to a group, say): they are still hidden with their ends. */
  const loose: Loose[] = [];
  const asts = new Map<SVGPathElement, string>();
  for (const el of ownElements(svg, EDGES_13)) {
    const path = edgePath13(el);
    if (path !== null) asts.set(path, el.getAttribute('data-ast') ?? '');
  }
  const paths = new Set(asts.size > 0 ? asts.keys() : ownElements<SVGPathElement>(svg, form.edges));
  // An edge has count + 1 points; this many fit for each edge within the diagram's limit.
  const share = Math.floor(DIAGRAM_POINTS / Math.max(1, paths.size)) - 1;
  // The names of the subgraphs, to tell an edge to one (which ELK ends close to a node inside it).
  const subgraphs = form.subgraphEnds
    ? ownElements(svg, 'g.cluster').map((c) => c.getAttribute('data-id') ?? (svg.id !== '' && c.id.startsWith(`${svg.id}-`) ? c.id.slice(svg.id.length + 1) : c.id)).filter((s) => s !== '')
    : [];
  for (const path of paths) {
    const length = path.getTotalLength();
    const ast = asts.get(path);
    if (!(length > 0) && ast === undefined) continue;
    const count = Math.max(1, Math.min(EDGE_POINTS - 1, share, Math.max(MIN_EDGE_POINTS, Math.round(length / POINT_SPACING))));
    const map = toRoot(path);
    const at = (d: number): Point => {
      const p = path.getPointAtLength(d);
      return map(p.x, p.y);
    };
    let ends: [string | null, string | null];
    const named = ast === undefined ? [] : endsIn13(ast).map(([a, b]): [string, string] => [named13.get(a) ?? a, named13.get(b) ?? b]);
    if (ast !== undefined) ends = named.find(([a, b]) => nodes.has(a) && nodes.has(b)) ?? [null, null];
    else if (form.namedEnds) ends = endsInId(path.id, nodes) ?? [null, null];
    else if (subgraphs.length > 0 && toSubgraph(path.getAttribute('data-id') ?? path.id, subgraphs, nodes)) ends = [null, null];
    else ends = [nearest(at(0)), nearest(at(length))];
    const [from, to] = ends;
    if (from === null || to === null) {
      unmatched++;
      loose.push({ path, named });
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
  const titles = textBoxes('g.cluster-label, text.cluster-label');
  if (groups.length > 0) titles.push(...textBoxes(':scope > g.label', groups));
  const { parts, links } = graphParts(svg, kind, nodes, edges, groups, loose);
  return { nodes, edges, labels: textBoxes(form.labels), titles, unmatched, paint: form.paint, notation: form.notation, parts, links, doubt: null };
}

/**
 * The parts a script can name in a diagram of nodes and edges: the nodes, which are its places,
 * and the groups (subgraphs, composite states, lanes, system boundaries, blocks that hold blocks),
 * with what to hide with each, and the edges, drawn only while both their ends are.
 */
function graphParts(svg: SVGSVGElement, kind: GraphKind, nodes: Map<string, DiagramNode>, edges: DiagramEdge[], blockGroups: SVGGraphicsElement[], loose: Loose[]): { parts: Part[]; links: Link[] } {
  const form = SHAPES[kind];
  const toRoot = rootTransform(svg);
  const boxOf = (el: SVGGraphicsElement): Box => {
    const bb = extentOf(el);
    const map = toRoot(el);
    const a = map(bb.x, bb.y);
    const b = map(bb.x + bb.width, bb.y + bb.height);
    return { x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
  };
  const groups: Part[] = [];
  const groupElements = [...ownElements<SVGGraphicsElement>(svg, 'g.cluster, g.statediagram-cluster'), ...blockGroups];
  for (const g of new Set(groupElements)) {
    const title = g.querySelector(':scope > g.cluster-label') ?? g.querySelector(':scope > text.cluster-label') ?? g.querySelector(':scope > g.label');
    const rect = g.querySelector<SVGGraphicsElement>(':scope > rect, :scope > g > rect.outer');
    groups.push({
      key: groupKey(groups.length + 1),
      role: 'group',
      id: groupId(svg, g, kind),
      text: drawnText(title) || null,
      number: null,
      place: false,
      element: g,
      box: boxOf(rect ?? g),
      outline: rect ? shapesIn(g, ':scope > rect, :scope > g > rect.outer') : [g],
      with: [g],
      within: [],
    });
  }
  const area = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);
  /** The smallest group (other than `self`) that holds a box's middle. */
  const holder = (box: Box, self: Part | null): Part | null => {
    let best: Part | null = null;
    for (const g of groups) {
      if (g === self || !inside(g.box, centre(box)) || area(g.box) <= area(box)) continue;
      if (!best || area(g.box) < area(best.box)) best = g;
    }
    return best;
  };
  for (const g of groups) {
    const up = holder(g.box, g);
    if (up) g.within = [up.key];
  }
  const parts: Part[] = [];
  for (const n of nodes.values()) {
    const up = holder(n, null);
    // A node with a link (`click … href`) is drawn inside an <a>, which goes with it.
    const link = n.element.parentElement instanceof SVGAElement && n.element.parentElement.childElementCount === 1 ? n.element.parentElement : null;
    parts.push({
      key: n.id,
      role: 'node',
      id: n.id,
      text: drawnText(form.name(n.element)) || null,
      number: null,
      place: true,
      element: n.element,
      box: { x0: n.x0, y0: n.y0, x1: n.x1, y1: n.y1 },
      outline: [],
      with: [link ?? n.element],
      within: up ? [up.key] : [],
    });
  }
  // A note of a state diagram (a node with the ID of its state and "----note") is drawn while its
  // state is, a composite state too.
  if (kind === 'stateDiagram') {
    const byNode = new Map([...groups, ...parts].map((p) => [p.id, p]));
    for (const p of parts) {
      const of = /^(.+)----note(?:-\d+)?$/.exec(p.id ?? '');
      const noteEdge = /^note:\d+$/.test(p.id ?? '') ? ownElements<SVGGraphicsElement>(svg, 'g.note-edge[data-id]').find((e) => e.getAttribute('data-id')?.endsWith(`-${p.id}`)) : undefined;
      const owner = of?.[1] ?? noteEdge?.getAttribute('data-id')?.slice(0, -(p.id as string).length - 1);
      const state = owner === undefined ? undefined : byNode.get(owner);
      if (state && state !== p) {
        p.within.push(state.key);
        if (noteEdge) p.with.push(noteEdge);
      }
    }
  }
  parts.push(...groups);

  // The text of each edge, by the data-id of its label; the multiplicities by the nearest end.
  const labels = new Map<string, SVGGraphicsElement>();
  for (const l of ownElements<SVGGraphicsElement>(svg, 'g.edgeLabel')) {
    const id = l.querySelector(':scope > g.label')?.getAttribute('data-id') ?? l.getAttribute('data-id');
    if (id) labels.set(id, l);
  }
  const links: Link[] = edges.map((e) => {
    const label = labels.get(edgeIdOf(svg, e.element));
    const drawn = drawnWith(e.element);
    return { from: e.from, to: e.to, with: label ? [...drawn, label] : drawn };
  });
  // An edge items do not follow has its ends at groups (or at a node and a group): the part each end
  // is at, named at the end of its id in a block diagram, otherwise the nearest part (a group by its
  // border, which such an edge ends at, a node by its box), and among parts as near, the smallest.
  // It is drawn while both are.
  if (loose.length > 0) {
    const byId = new Map<string, string>();
    for (const p of parts) if (p.id !== null && !byId.has(p.id)) byId.set(p.id, p.key);
    const area = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);
    const at = (pt: Point | null): string | null => {
      if (!pt) return null;
      let best: Part | null = null;
      let bestDistance = Infinity;
      for (const p of parts) {
        const b = p.box;
        const d = p.role === 'group' && inside(b, pt) ? Math.min(pt[0] - b.x0, b.x1 - pt[0], pt[1] - b.y0, b.y1 - pt[1]) : distanceToBox(b, pt);
        if (d >= END_DISTANCE) continue;
        if (d < bestDistance - 0.5 || (Math.abs(d - bestDistance) <= 0.5 && best && area(p.box) < area(best.box))) {
          best = p;
          bestDistance = Math.min(d, bestDistance);
        }
      }
      return best?.key ?? null;
    };
    for (const { path, named } of loose) {
      let ends: (string | null)[];
      if (named.length > 0) {
        const pick = named.find(([a, b]) => byId.has(a) && byId.has(b)) ?? named.find(([a, b]) => byId.has(a) || byId.has(b)) ?? (named[0] as [string, string]);
        ends = pick.map((w) => byId.get(w) ?? null);
      } else if (form.namedEnds) {
        const words = path.id.split('-');
        ends = [words[words.length - 2], words[words.length - 1]].map((w) => (w === undefined ? null : byId.get(w) ?? null));
      } else ends = endsOf(svg, path).map(at);
      const [a, b] = ends;
      if (!a && !b) continue;
      const label = labels.get(edgeIdOf(svg, path));
      const drawn = drawnWith(path);
      links.push({ from: (a ?? b) as string, to: (b ?? a) as string, with: label ? [...drawn, label] : drawn });
    }
  }
  const terminals = ownElements<SVGGraphicsElement>(svg, 'g.edgeTerminals');
  if (terminals.length > 0 && edges.length > 0) {
    // Only the two ends of each edge are read: the points along it are read when an item uses it.
    const ends = edges.map((e) => endsOf(svg, e.element));
    for (const t of terminals) {
      const c = centre(boxOf(t));
      let best = -1;
      let bestDistance = Infinity;
      ends.forEach((pts, k) => {
        for (const p of pts) {
          if (!p) continue;
          const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
          if (d < bestDistance) {
            bestDistance = d;
            best = k;
          }
        }
      });
      if (best >= 0) links[best]?.with.push(t);
    }
  }
  return { parts, links };
}
