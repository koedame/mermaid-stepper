/*
 * Reads an architecture diagram. In Mermaid 13 a service, a junction and a group are g.architecture-service,
 * g.architecture-junction and g.architecture-group with data-id="service:<ID>" ("junction:", "group:"), the
 * title is in g.architecture-service-label, and an edge is path.edge[data-id="edge:<from ID>-><to ID>"].
 * In Mermaid 11.16 to 12.4:
 *
 *   service   g.architecture-service#<svg>-service-<ID> in g.architecture-services: a <g> with its
 *             title (a <tspan> a line, holding a <tspan> a word), and a <g> with its icon (an <svg>
 *             whose first shape is the square) or, without one, path.node-bkg
 *   junction  g.architecture-junction > g > rect#<svg>-node-<ID> (not filled)
 *   group     rect.node-bkg#<svg>-group-<ID> in g.architecture-groups, then a <g> with its icon and
 *             its title
 *   edge      a <g> in g.architecture-edges: path.edge#<svg>-L_<from ID>_<to ID>_<n>, then a
 *             polygon.arrow at each end with an arrow, and a <g> with its label
 *
 * An ID may hold "_", so the ends of an edge are found by trying each "_" of its id as the place
 * between two IDs; where more than one way reads two IDs, the way whose parts are nearest the ends
 * of the path is taken. A service, a junction or a group is in the group the source writes after
 * `in` (a comment at the end of the line and the lines of an `accDescr { … }` block left out, as
 * Mermaid leaves them out); one the source does not write, or writes in a way that is not read, is
 * in the smallest group whose box holds it.
 *
 * Parts are named by their IDs or texts, not numbers. A service is drawn only while its group is;
 * an edge, while both its ends are. Items follow the edges.
 */

import { afterSvgId, boxer, distanceToBox, drawnText, endsOf, keyOf, ownElements, partsMap, pointsAlong, type Box, type DiagramEdge, type DiagramMap, type Link, type Part } from './common.js';
import { sourceLines } from './drawn.js';

/** The start of a line that declares a part, with its ID. */
const DECLARED = /^\s*(?:service|junction|group)\s+([\w-]+)/;

/**
 * The group the source puts each service, junction or group in (`null` for none), by ID: what
 * follows its icon and title is `in <group>`, or nothing. A line that ends another way is not
 * known, and its ID is left out. Each line is read once from end to end, however long it is.
 */
export function writtenGroups(source: string): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const { text } of sourceLines(source, /^architecture-beta$/, { comments: true, descriptions: true }) ?? []) {
    const m = DECLARED.exec(text);
    if (!m) continue;
    const rest = text.slice(m[0].length).trimEnd();
    // The icon and the title end with ")" or "]"; a junction has neither.
    const closed = (upTo: string): boolean => upTo === '' || upTo.endsWith(')') || upTo.endsWith(']');
    const words = rest.split(/\s+/);
    const n = words.length;
    const group = words[n - 1] as string;
    if (n >= 2 && words[n - 2] === 'in' && /^[\w-]+$/.test(group) && closed(words[n - 3] ?? '')) out.set(m[1] as string, group);
    else if (closed(rest)) out.set(m[1] as string, null);
  }
  return out;
}

const holds = (outer: Box, inner: Box): boolean => inner.x0 >= outer.x0 - 0.5 && inner.y0 >= outer.y0 - 0.5 && inner.x1 <= outer.x1 + 0.5 && inner.y1 <= outer.y1 + 0.5;
const area = (b: Box): number => (b.x1 - b.x0) * (b.y1 - b.y0);

export function readArchitecture(svg: SVGSVGElement, written: Map<string, string | null> | null): DiagramMap | null {
  const box = boxer(svg);
  const idAfter = (el: Element, what: string): string | null => {
    const rest = afterSvgId(svg, el.id);
    return rest !== null && rest.startsWith(`${what}-`) ? rest.slice(what.length + 1) : null;
  };
  const idOf = (el: Element, what: string): string | null => {
    const named = el.getAttribute('data-id');
    if (named !== null) return named.startsWith(`${what}:`) ? named.slice(what.length + 1) : null;
    return idAfter(el, what === 'junction' ? 'node' : what);
  };
  const services: Part[] = [];
  for (const g of ownElements<SVGGElement>(svg, 'g.architecture-services > g.architecture-service')) {
    const id = idOf(g, 'service');
    if (id === null) continue;
    const kids = Array.from(g.children).filter((k): k is SVGGElement => k instanceof SVGGElement);
    const title = kids.find((k) => k.querySelector('text'));
    const icon = kids.find((k) => k !== title);
    // The square: the first shape of the icon's <svg> (the icon's own shape in Mermaid 13), or the background drawn without an icon.
    const square = icon?.querySelector<SVGGraphicsElement>(g.hasAttribute('data-id') ? ':scope > rect, :scope > path' : 'svg rect, svg path') ?? g.querySelector<SVGGraphicsElement>(':scope > g > path.node-bkg') ?? icon ?? g;
    services.push({
      key: keyOf('service', services.length + 1), role: 'service', id, text: title ? drawnText(title.querySelector('text')) || null : null, number: null,
      place: true, element: square, box: box(icon ?? g), outline: [square], with: [g], within: [],
    });
  }
  const junctions: Part[] = [];
  for (const r of ownElements<SVGRectElement>(svg, 'g.architecture-services > g.architecture-junction > g > rect, g.architecture-services > g.architecture-junction[data-id] > rect')) {
    const holder = r.closest('g.architecture-junction') as SVGGElement;
    const id = holder.hasAttribute('data-id') ? idOf(holder, 'junction') : idAfter(r, 'node');
    if (id === null) continue;
    junctions.push({ key: keyOf('junction', junctions.length + 1), role: 'junction', id, text: null, number: null, place: true, element: r, box: box(r), outline: [r], with: [holder], within: [] });
  }
  if (services.length + junctions.length === 0) return null;
  const groups: Part[] = [];
  for (const g of ownElements<SVGGElement>(svg, 'g.architecture-groups > g.architecture-group[data-id]')) {
    const id = idOf(g, 'group');
    const r = g.querySelector<SVGRectElement>(':scope > rect.node-bkg');
    if (id === null || !r) continue;
    groups.push({ key: keyOf('group', groups.length + 1), role: 'group', id, text: drawnText(g.querySelector(':scope > g.architecture-service-label text')) || null, number: null, place: false, element: r, box: box(r), outline: [r], with: [g], within: [] });
  }
  for (const r of ownElements<SVGRectElement>(svg, 'g.architecture-groups > rect.node-bkg')) {
    const id = idAfter(r, 'group');
    if (id === null) continue;
    const label = r.nextElementSibling instanceof SVGGElement ? r.nextElementSibling : null;
    groups.push({ key: keyOf('group', groups.length + 1), role: 'group', id, text: drawnText(label?.querySelector('text')) || null, number: null, place: false, element: r, box: box(r), outline: [r], with: label ? [r, label] : [r], within: [] });
  }

  const parts = [...services, ...junctions, ...groups];
  const byId = new Map(parts.map((p) => [p.id as string, p]));
  for (const p of parts) {
    const named = written?.get(p.id as string);
    if (named !== undefined) {
      const group = named === null ? undefined : byId.get(named);
      if (group?.role === 'group') p.within = [group.key];
      continue;
    }
    let best: Part | null = null;
    for (const g of groups) if (g !== p && holds(g.box, p.box) && (!best || area(g.box) < area(best.box))) best = g;
    if (best) p.within = [best.key];
  }

  const edges: DiagramEdge[] = [];
  const links: Link[] = [];
  let unmatched = 0;
  const paths = ownElements<SVGPathElement>(svg, 'g.architecture-edges > g > path.edge');
  for (const path of paths) {
    const named = path.getAttribute('data-id');
    const sep = named === null ? '_' : '->';
    const body = named === null ? /^L_(.+)_\d+$/.exec(afterSvgId(svg, path.id) ?? '')?.[1] : /^edge:(.+)$/s.exec(named)?.[1];
    // Each ID that starts the body, and is followed by "_" and another ID.
    const ways: [Part, Part][] = [];
    for (const [id, a] of byId) {
      if (!body || body.length <= id.length + sep.length || !body.startsWith(id) || !body.startsWith(sep, id.length)) continue;
      const b = byId.get(body.slice(id.length + sep.length));
      if (b) ways.push([a, b]);
    }
    const [start, end] = endsOf(svg, path);
    let way = ways[0];
    if (ways.length > 1 && start && end) {
      const cost = (w: [Part, Part]) => Math.max(distanceToBox(w[0].box, start), distanceToBox(w[1].box, end));
      way = ways.slice().sort((x, y) => cost(x) - cost(y))[0];
    }
    if (!way || (ways.length > 1 && !start)) {
      unmatched++;
      continue;
    }
    const [from, to] = way;
    const drawn = Array.from(path.parentElement?.children ?? []).filter((c): c is SVGGraphicsElement => c instanceof SVGGraphicsElement);
    links.push({ from: from.key, to: to.key, with: drawn });
    // An edge from a part to itself is drawn, but leads nowhere.
    if (from === to) continue;
    if (!from.place || !to.place) {
      unmatched++;
      continue;
    }
    const points = pointsAlong(svg, path, 16, paths.length);
    edges.push({ from: from.key, to: to.key, get points() { return points(); }, box: box(path), element: path, markerStart: null, markerEnd: null });
  }
  const map = partsMap(parts, { edges, links, containers: new Set(['group']) });
  map.unmatched = unmatched;
  return map;
}
